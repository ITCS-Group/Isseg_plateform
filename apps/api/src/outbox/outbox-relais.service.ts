import {
  Inject,
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { OutboxEventStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma/prisma.service';
import { CONFIG_OUTBOX, CONFIG_REDIS, type ConfigOutbox, type ConfigRedis } from './outbox.config';
import { FILES_OUTBOX, REGISTRE_OUTBOX, type RegistreOutbox } from './outbox.evenements';
import { PUBLICATEUR_FILES, type PublicateurFiles } from './publicateur-files';

/** Événement réservé par un cycle (ligne renvoyée par `RETURNING`). */
export interface EvenementReserve {
  id: string;
  aggregateId: string;
  eventType: string;
  payload: Prisma.JsonValue;
  attempts: number;
  createdAt: Date;
  /** Numéro de séquence attribué à l'insertion : ordre de publication. */
  ordre: number;
  /** Date de réservation : sert de jeton pour les mises à jour suivantes. */
  lockedAt: Date;
}

/** Compte rendu d'un cycle, pour les journaux et les tests. */
export interface BilanCycle {
  /** PROCESSING bloqués remis en PENDING. */
  repris: number;
  /** PROCESSING bloqués passés en FAILED (non réessayables ou tentatives épuisées). */
  abandonnesApresBlocage: number;
  reserves: number;
  publies: number;
  /** Événements de journal sans file : PROCESSED sans publication. */
  sansFile: number;
  /** Échecs de publication remis en PENDING avec délai. */
  reportes: number;
  /** Passés en FAILED pendant le cycle (type inconnu, tentatives épuisées, non réessayable). */
  echoues: number;
  /** Réservés mais rendus sans traitement après un échec de publication. */
  liberes: number;
}

/** Longueur maximale de `lastError`. */
export const LONGUEUR_MAX_ERREUR = 500;
/** Délai avant la 2ᵉ tentative de publication, doublé ensuite. */
export const DELAI_REPORT_INITIAL_MS = 30_000;
/** Plafond du délai entre deux tentatives de publication. */
export const DELAI_REPORT_MAX_MS = 30 * 60_000;

/** Attente maximale du réveil du worker : un démarrage à froid prend près d'une minute. */
export const DELAI_REVEIL_WORKER_MS = 90_000;

/** Délai entre deux relevés des échecs du worker. */
export const INTERVALLE_RELEVE_ECHECS_MS = 60_000;
/** Échecs relevés au plus par file et par relevé ; le reste attend le suivant. */
export const MAX_ECHECS_RELEVES = 100;
/** Files dont les échecs de traitement sont relevés. */
const FILES_RELEVEES = [
  FILES_OUTBOX.MOODLE_SYNC,
  FILES_OUTBOX.NOTIFICATIONS_EMAIL,
  FILES_OUTBOX.DOCUMENTS_PDF,
] as const;

const MESSAGE_BLOCAGE_REPRIS = 'Reprise : événement resté en PROCESSING au-delà du délai de reprise';
const MESSAGE_BLOCAGE_NON_REESSAYABLE =
  'Bloqué en PROCESSING au-delà du délai de reprise : publication incertaine, ' +
  'type non réessayable, relance manuelle requise';
const MESSAGE_BLOCAGE_EPUISE =
  'Bloqué en PROCESSING au-delà du délai de reprise : nombre maximal de tentatives atteint';

/**
 * Message d'erreur sûr pour `lastError` et les journaux : première ligne
 * seulement (aucune pile), identifiants retirés des URL, secrets connus
 * masqués, longueur bornée.
 */
export function messageErreurSur(erreur: unknown, secrets: readonly string[] = []): string {
  let message =
    erreur instanceof Error
      ? `${erreur.name}: ${erreur.message}`
      : typeof erreur === 'string'
        ? erreur
        : 'Erreur inconnue';
  message = message.split(/\r?\n/)[0];
  message = message.replace(/\/\/[^\s/@]*@/g, '//***@');
  for (const secret of secrets) {
    if (secret) message = message.split(secret).join('***');
  }
  return message.length > LONGUEUR_MAX_ERREUR
    ? `${message.slice(0, LONGUEUR_MAX_ERREUR - 1)}…`
    : message;
}

/** Délai avant la tentative suivante, après `tentatives` échecs. */
export function delaiAvantNouvelleTentative(tentatives: number): number {
  const exposant = Math.max(0, tentatives - 1);
  return Math.min(DELAI_REPORT_INITIAL_MS * 2 ** exposant, DELAI_REPORT_MAX_MS);
}

/**
 * Relais d'outbox (chantier B-05a) : lit `OutboxEvent` et publie chaque
 * événement dans la file BullMQ de son type.
 *
 * Cycle, toutes les `OUTBOX_INTERVALLE_MS`, ou aussitôt si le lot précédent
 * était plein (jamais deux cycles simultanés dans un même processus) :
 * 1. **reprise** des événements restés en `PROCESSING` au-delà de
 *    `OUTBOX_DELAI_REPRISE_MS` (arrêt brutal pendant une publication) ;
 * 2. **réservation** d'au plus `OUTBOX_TAILLE_LOT` événements `PENDING`
 *    disponibles, passés en `PROCESSING` en une seule requête
 *    (`FOR UPDATE SKIP LOCKED`) : plusieurs instances de l'API peuvent tourner
 *    sans jamais réserver le même événement ;
 * 3. **publication** de chacun, dans l'ordre d'écriture, avec `jobId` = id de
 *    l'événement (BullMQ ignore un doublon), puis `PROCESSED`.
 *
 * Échec de publication : `attempts` + 1 et `lastError` (sans secret), retour
 * en `PENDING` avec un délai croissant, ou `FAILED` au-delà de
 * `OUTBOX_TENTATIVES_MAX` — immédiatement pour un type non réessayable
 * (finance, notes). Le reste du lot est alors rendu sans être compté comme
 * une tentative : une panne de Redis n'épuise pas les tentatives de tout le
 * lot en un cycle.
 *
 * Une fois par minute, les jobs que le worker a **abandonnés** (tentatives
 * épuisées, erreur définitive) repassent leur événement en `FAILED` : sans ce
 * relevé, `PROCESSED` ne dirait que « remis à la file », et l'échec ne serait
 * ni visible ni relançable.
 *
 * Chaque mise à jour après réservation est conditionnée par `status =
 * PROCESSING` et `lockedAt` : si l'événement a été repris entre-temps par une
 * autre instance, la mise à jour est sans effet.
 *
 * Avec `OUTBOX_REVEIL_WORKER_URL`, l'adresse de santé du worker est appelée au
 * démarrage puis après chaque cycle ayant publié : un hébergement qui endort le
 * worker faute de visites le relance ainsi. L'appel n'est jamais attendu et son
 * échec est sans effet, les jobs restant dans Redis.
 *
 * Désactivé par défaut (`OUTBOX_RELAIS_ACTIF=false`) : aucun cycle, aucune
 * connexion Redis.
 */
@Injectable()
export class OutboxRelaisService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(OutboxRelaisService.name);
  private minuterie?: NodeJS.Timeout;
  private cycleEnCours?: Promise<void>;
  private arrete = false;
  private dernierReleveMs = 0;
  private reveilEnCours = false;
  private readonly arret = new AbortController();

  constructor(
    private readonly prisma: PrismaService,
    @Inject(CONFIG_OUTBOX) private readonly config: ConfigOutbox,
    @Inject(CONFIG_REDIS) private readonly configRedis: ConfigRedis,
    @Inject(REGISTRE_OUTBOX) private readonly registre: RegistreOutbox,
    @Inject(PUBLICATEUR_FILES) private readonly publicateur: PublicateurFiles,
  ) {}

  // ── Cycle de vie ──────────────────────────────────────────────────────────

  onApplicationBootstrap(): void {
    if (!this.config.relaisActif) {
      const message =
        "Relais d'outbox désactivé (OUTBOX_RELAIS_ACTIF=false) : les événements restent en attente";
      // En production, aucun e-mail, PDF ni synchronisation Moodle ne partirait.
      if (this.enProduction()) this.logger.warn(`${message}, aucun envoi ne partira`);
      else this.logger.log(message);
      return;
    }
    this.logger.log(
      `Relais d'outbox actif : cycle toutes les ${this.config.intervalleMs} ms, ` +
        `lots de ${this.config.tailleLot}, ${this.config.tentativesMax} tentatives au plus`,
    );
    this.planifier();
    // Nouvelles tentatives laissées en attente dans Redis par un worker endormi.
    void this.reveillerWorker();
  }

  async onModuleDestroy(): Promise<void> {
    this.arrete = true;
    this.arret.abort();
    clearTimeout(this.minuterie);
    await this.cycleEnCours;
    await this.publicateur.fermer();
  }

  private planifier(delaiMs = this.config.intervalleMs): void {
    if (this.arrete) return;
    this.minuterie = setTimeout(() => void this.tourner(), delaiMs);
    this.minuterie.unref();
  }

  private async tourner(): Promise<void> {
    let resteAPublier = false;
    this.cycleEnCours = this.releverEchecsSiBesoin()
      .then(() => this.executerCycle())
      .then((bilan) => {
        this.journaliser(bilan);
        if (bilan.publies > 0) void this.reveillerWorker();
        // Lot plein et publié : d'autres événements attendent sans doute.
        // Après un échec, on garde l'intervalle normal.
        resteAPublier =
          bilan.reserves === this.config.tailleLot && bilan.reportes === 0 && bilan.liberes === 0;
      })
      .catch((erreur: unknown) => {
        // Base indisponible, par exemple : on retente au cycle suivant.
        this.logger.error(`Cycle du relais interrompu : ${this.messageSur(erreur)}`);
      });
    await this.cycleEnCours;
    this.cycleEnCours = undefined;
    this.planifier(resteAPublier ? 0 : undefined);
  }

  // ── Réveil du worker ──────────────────────────────────────────────────────

  /** Ne rejette jamais ; un seul appel à la fois. */
  private async reveillerWorker(): Promise<void> {
    const url = this.config.reveilWorkerUrl;
    if (!url || this.reveilEnCours || this.arrete) return;
    this.reveilEnCours = true;
    try {
      const reponse = await fetch(url, {
        redirect: 'manual',
        signal: AbortSignal.any([this.arret.signal, AbortSignal.timeout(DELAI_REVEIL_WORKER_MS)]),
      });
      await reponse.body?.cancel();
      if (!reponse.ok) this.logger.warn(`Réveil du worker : réponse HTTP ${reponse.status}`);
    } catch (erreur) {
      if (!this.arrete) this.logger.warn(`Réveil du worker impossible : ${this.messageSur(erreur)}`);
    } finally {
      this.reveilEnCours = false;
    }
  }

  // ── Échecs du worker ──────────────────────────────────────────────────────

  private async releverEchecsSiBesoin(): Promise<void> {
    const maintenant = this.maintenant().getTime();
    if (maintenant - this.dernierReleveMs < INTERVALLE_RELEVE_ECHECS_MS) return;
    this.dernierReleveMs = maintenant;
    try {
      const releves = await this.releverEchecs();
      if (releves > 0) this.logger.warn(`${releves} envoi(s) abandonné(s) par le worker, passés en FAILED`);
    } catch (erreur) {
      // Redis indisponible : la publication ne doit pas en dépendre.
      this.logger.warn(`Relevé des échecs du worker impossible : ${this.messageSur(erreur)}`);
    }
  }

  /**
   * Reporte dans l'outbox les échecs définitifs du worker. L'événement passe
   * en `FAILED` **avant** le retrait du job : un arrêt entre les deux est
   * rattrapé au relevé suivant. Le retrait est nécessaire à la relance : BullMQ
   * ignorerait un nouvel ajout portant le même identifiant.
   *
   * Un job sans événement dans cette base (Redis partagé avec une autre base)
   * est laissé en place.
   *
   * Le worker des documents signale lui-même ses échecs à l'API, et le document
   * se relance alors depuis sa fiche : seul un document que ce signalement n'a
   * pas atteint (API injoignable, secret refusé) passe ici en `FAILED`.
   */
  async releverEchecs(): Promise<number> {
    let releves = 0;
    for (const file of FILES_RELEVEES) {
      for (const { id, motif } of await this.publicateur.echecs(file, MAX_ECHECS_RELEVES)) {
        const aReporter = file !== FILES_OUTBOX.DOCUMENTS_PDF || (await this.documentEnSuspens(id));
        const { count } = aReporter
          ? await this.prisma.outboxEvent.updateMany({
              where: { id, status: OutboxEventStatus.PROCESSED },
              data: {
                status: OutboxEventStatus.FAILED,
                lastError: this.messageSur(
                  `Abandonné par le worker, à relancer. Dernier motif : ${motif || 'inconnu'}`,
                ),
              },
            })
          : { count: 0 };
        const connu = count > 0 || (await this.prisma.outboxEvent.count({ where: { id } })) > 0;
        if (connu) await this.publicateur.retirer(file, id);
        releves += count;
      }
    }
    return releves;
  }

  /** Le document attend toujours son PDF, et cet événement est sa dernière demande. */
  private async documentEnSuspens(evenementId: string): Promise<boolean> {
    const lignes = await this.prisma.$queryRaw<unknown[]>`
      SELECT 1 FROM "OutboxEvent" e
      JOIN "DocumentGenere" d ON d."id" = e."aggregateId"
      WHERE e."id" = ${evenementId} AND d."statut" = 'DEMANDE' AND d."revoqueLe" IS NULL
        AND NOT EXISTS (
          SELECT 1 FROM "OutboxEvent" s
          WHERE s."aggregateId" = e."aggregateId" AND s."eventType" = e."eventType" AND s."ordre" > e."ordre"
        )`;
    return lignes.length > 0;
  }

  // ── Cycle ─────────────────────────────────────────────────────────────────

  async executerCycle(): Promise<BilanCycle> {
    const bilan: BilanCycle = {
      repris: 0,
      abandonnesApresBlocage: 0,
      reserves: 0,
      publies: 0,
      sansFile: 0,
      reportes: 0,
      echoues: 0,
      liberes: 0,
    };

    await this.reprendreBloques(bilan);

    const lot = await this.reserver();
    bilan.reserves = lot.length;

    for (let i = 0; i < lot.length; i++) {
      const publie = await this.traiter(lot[i], bilan);
      if (!publie) {
        // Redis est probablement indisponible : inutile d'épuiser les
        // tentatives du reste du lot, qui sera repris au prochain cycle.
        bilan.liberes = await this.liberer(lot.slice(i + 1));
        break;
      }
    }

    return bilan;
  }

  /**
   * Réserve un lot d'événements `PENDING` disponibles et les passe en
   * `PROCESSING`, en une requête atomique. `SKIP LOCKED` : les lignes déjà
   * verrouillées par une autre instance sont ignorées, jamais attendues.
   *
   * Le lot est choisi et renvoyé dans l'ordre d'écriture (`ordre`, séquence
   * attribuée à l'insertion) : la valeur par défaut de `createdAt` est la
   * même pour tous les événements d'une transaction, et `UPDATE … RETURNING`
   * ne garantit aucun ordre, d'où le tri final sur le résultat de la CTE.
   */
  async reserver(): Promise<EvenementReserve[]> {
    const maintenant = this.maintenant();
    return this.prisma.$queryRaw<EvenementReserve[]>`
      WITH reserves AS (
        UPDATE "OutboxEvent"
        SET "status" = 'PROCESSING', "lockedAt" = ${maintenant}
        WHERE "id" IN (
          SELECT "id" FROM "OutboxEvent"
          WHERE "status" = 'PENDING' AND "availableAt" <= ${maintenant}
          ORDER BY "ordre" ASC
          LIMIT ${this.config.tailleLot}
          FOR UPDATE SKIP LOCKED
        )
        RETURNING "id", "aggregateId", "eventType", "payload", "attempts", "createdAt", "ordre", "lockedAt"
      )
      SELECT * FROM reserves ORDER BY "ordre" ASC
    `;
  }

  /**
   * Reprise des événements restés en `PROCESSING` trop longtemps. La reprise
   * compte comme une tentative : un événement qui ferait tomber le relais à
   * chaque publication finit en `FAILED` au lieu de boucler.
   */
  async reprendreBloques(bilan: BilanCycle): Promise<void> {
    const maintenant = this.maintenant();
    const bloque = {
      status: OutboxEventStatus.PROCESSING,
      lockedAt: { lt: new Date(maintenant.getTime() - this.config.delaiRepriseMs) },
    } satisfies Prisma.OutboxEventWhereInput;

    if (this.registre.nonReessayables.size > 0) {
      const { count } = await this.prisma.outboxEvent.updateMany({
        where: { ...bloque, eventType: { in: [...this.registre.nonReessayables] } },
        data: {
          status: OutboxEventStatus.FAILED,
          lockedAt: null,
          attempts: { increment: 1 },
          lastError: MESSAGE_BLOCAGE_NON_REESSAYABLE,
        },
      });
      bilan.abandonnesApresBlocage += count;
    }

    const epuises = await this.prisma.outboxEvent.updateMany({
      where: { ...bloque, attempts: { gte: this.config.tentativesMax - 1 } },
      data: {
        status: OutboxEventStatus.FAILED,
        lockedAt: null,
        attempts: { increment: 1 },
        lastError: MESSAGE_BLOCAGE_EPUISE,
      },
    });
    bilan.abandonnesApresBlocage += epuises.count;

    const repris = await this.prisma.outboxEvent.updateMany({
      where: bloque,
      data: {
        status: OutboxEventStatus.PENDING,
        lockedAt: null,
        availableAt: maintenant,
        attempts: { increment: 1 },
        lastError: MESSAGE_BLOCAGE_REPRIS,
      },
    });
    bilan.repris = repris.count;
  }

  /**
   * Traite un événement réservé. Renvoie `false` uniquement en cas d'échec de
   * publication (le cycle s'arrête alors).
   */
  private async traiter(evenement: EvenementReserve, bilan: BilanCycle): Promise<boolean> {
    const definition = Object.prototype.hasOwnProperty.call(
      this.registre.evenements,
      evenement.eventType,
    )
      ? this.registre.evenements[evenement.eventType]
      : undefined;

    if (!definition) {
      await this.terminer(evenement, {
        status: OutboxEventStatus.FAILED,
        lastError: messageErreurSur(
          `Type d'événement inconnu « ${evenement.eventType} » : aucune file associée ` +
            '(à déclarer dans src/outbox/outbox.evenements.ts)',
        ),
      });
      bilan.echoues++;
      this.logger.warn(`Événement ${evenement.id} : type inconnu, passé en FAILED`);
      return true;
    }

    if (definition.file === null) {
      await this.terminer(evenement, {
        status: OutboxEventStatus.PROCESSED,
        processedAt: this.maintenant(),
        lastError: null,
      });
      bilan.sansFile++;
      return true;
    }

    const nonReessayable = this.registre.nonReessayables.has(evenement.eventType);
    const optionsFile = this.registre.optionsFiles[definition.file];

    try {
      await this.publicateur.publier(
        definition.file,
        evenement.eventType,
        {
          eventId: evenement.id,
          eventType: evenement.eventType,
          aggregateId: evenement.aggregateId,
          createdAt: evenement.createdAt.toISOString(),
          payload: evenement.payload,
        },
        {
          jobId: evenement.id,
          tentatives: nonReessayable ? 1 : optionsFile.tentatives,
          delaiReessaiMs: optionsFile.delaiReessaiMs,
        },
      );
    } catch (erreur) {
      await this.enregistrerEchec(evenement, erreur, nonReessayable, bilan);
      return false;
    }

    await this.terminer(evenement, {
      status: OutboxEventStatus.PROCESSED,
      processedAt: this.maintenant(),
      lastError: null,
    });
    bilan.publies++;
    return true;
  }

  private async enregistrerEchec(
    evenement: EvenementReserve,
    erreur: unknown,
    nonReessayable: boolean,
    bilan: BilanCycle,
  ): Promise<void> {
    const tentatives = evenement.attempts + 1;
    const message = this.messageSur(erreur);
    const definitif = nonReessayable || tentatives >= this.config.tentativesMax;

    await this.terminer(evenement, {
      attempts: tentatives,
      lastError: message,
      ...(definitif
        ? { status: OutboxEventStatus.FAILED }
        : {
            status: OutboxEventStatus.PENDING,
            availableAt: new Date(
              this.maintenant().getTime() + delaiAvantNouvelleTentative(tentatives),
            ),
          }),
    });

    if (definitif) {
      bilan.echoues++;
      this.logger.error(
        `Événement ${evenement.id} (${evenement.eventType}) en FAILED après ${tentatives} ` +
          `tentative(s)${nonReessayable ? ' (type non réessayable)' : ''} : ${message}`,
      );
    } else {
      bilan.reportes++;
      this.logger.warn(
        `Publication de ${evenement.id} (${evenement.eventType}) en échec, ` +
          `tentative ${tentatives}/${this.config.tentativesMax} : ${message}`,
      );
    }
  }

  /** Rend des événements réservés non traités, sans compter de tentative. */
  private async liberer(evenements: EvenementReserve[]): Promise<number> {
    let liberes = 0;
    for (const evenement of evenements) {
      liberes += await this.terminer(evenement, { status: OutboxEventStatus.PENDING });
    }
    return liberes;
  }

  /**
   * Mise à jour finale d'un événement réservé, conditionnée par la
   * réservation : sans effet si l'événement a été repris entre-temps.
   */
  private async terminer(
    evenement: EvenementReserve,
    data: Prisma.OutboxEventUpdateManyMutationInput,
  ): Promise<number> {
    const { count } = await this.prisma.outboxEvent.updateMany({
      where: {
        id: evenement.id,
        status: OutboxEventStatus.PROCESSING,
        lockedAt: evenement.lockedAt,
      },
      data: { ...data, lockedAt: null },
    });
    if (count === 0) {
      this.logger.warn(
        `Événement ${evenement.id} : réservation perdue (repris par une autre instance)`,
      );
    }
    return count;
  }

  // ── Utilitaires ───────────────────────────────────────────────────────────

  protected enProduction(): boolean {
    return process.env.NODE_ENV === 'production';
  }

  /** Horloge, isolée pour les tests. */
  protected maintenant(): Date {
    return new Date();
  }

  private messageSur(erreur: unknown): string {
    return messageErreurSur(erreur, this.configRedis.password ? [this.configRedis.password] : []);
  }

  private journaliser(bilan: BilanCycle): void {
    const actif = Object.values(bilan).some((valeur) => valeur > 0);
    if (!actif) return;
    this.logger.log(
      `Cycle du relais : ${bilan.reserves} réservé(s), ${bilan.publies} publié(s), ` +
        `${bilan.sansFile} sans file, ${bilan.reportes} reporté(s), ${bilan.echoues} en échec, ` +
        `${bilan.liberes} rendu(s), ${bilan.repris} repris, ` +
        `${bilan.abandonnesApresBlocage} abandonné(s) après blocage`,
    );
  }
}
