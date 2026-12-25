import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { CategorieNotification, OrigineRecette, Prisma, StatutOrdreRecettes } from '@prisma/client';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { AuditService } from '../../common/audit/audit.service';
import { PrismaService } from '../../database/prisma/prisma.service';
import { NotificationsService } from '../../notifications/notifications.service';
import { aujourdhui } from './ordres-recettes.service';
import { CONFIG_RECETTES, type ConfigRecettes } from './recettes.config';
import {
  AjouterReceptionDto,
  AlertesSubventionsResponseDto,
  AnnulerReceptionDto,
  CreerSubventionDto,
  EtatSubvention,
  ListRetardsQueryDto,
  ListSubventionsQueryDto,
  ModifierSubventionDto,
  PaginatedSubventionsResponseDto,
  ReceptionSubventionDto,
  SubventionDetailDto,
  SubventionResponseDto,
  SuiviExerciceDto,
} from './dto/subventions.dto';

type Appelant = Pick<AuthenticatedUser, 'id' | 'roles'>;
type Tx = Prisma.TransactionClient;

const SUBVENTION_SELECT = {
  id: true,
  exercice: true,
  trimestre: true,
  montantAttendu: true,
  montantRecu: true,
  dateEcheance: true,
  observations: true,
  alertes: true,
  derniereAlerteLe: true,
  version: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.SubventionTrimestrielleSelect;

type LigneSubvention = Prisma.SubventionTrimestrielleGetPayload<{ select: typeof SUBVENTION_SELECT }>;

const RECEPTION_SELECT = {
  id: true,
  dateReception: true,
  montant: true,
  ordreRecettesId: true,
  reference: true,
  observations: true,
  saisieParId: true,
  annuleeLe: true,
  annuleeParId: true,
  motifAnnulation: true,
  createdAt: true,
} satisfies Prisma.ReceptionSubventionSelect;

type LigneReception = Prisma.ReceptionSubventionGetPayload<{ select: typeof RECEPTION_SELECT }>;

const OPTIONS_TX = { timeout: 15_000, maxWait: 5_000 };
const JOUR_MS = 86_400_000;
const LOT_ALERTES = 200;
const MESSAGE_INTROUVABLE = 'Subvention trimestrielle introuvable';
const MESSAGE_VERSION = 'La subvention a été modifiée entre-temps : relire puis recommencer';
/** Statuts d'un ordre de recettes auquel une réception peut se rattacher. */
const STATUTS_ORDRE_RATTACHABLE: readonly StatutOrdreRecettes[] = [
  StatutOrdreRecettes.EMIS,
  StatutOrdreRecettes.RECOUVRE,
];

const versDate = (jour: string) => new Date(`${jour}T00:00:00Z`);
const versJour = (date: Date) => date.toISOString().slice(0, 10);

/** Dernier jour du trimestre (hypothèse d'échéance par défaut, à confirmer avec la DAF). */
export function finDeTrimestre(exercice: number, trimestre: number): string {
  return versJour(new Date(Date.UTC(exercice, trimestre * 3, 0)));
}

/** Premier jour du trimestre. */
export function debutDeTrimestre(exercice: number, trimestre: number): string {
  return versJour(new Date(Date.UTC(exercice, (trimestre - 1) * 3, 1)));
}

/**
 * État d'un trimestre à une date donnée : reçu dès que le montant reçu
 * couvre l'attendu ; sinon en retard une fois l'échéance passée ; sinon
 * partiel ou à venir.
 */
export function etatSubvention(
  s: Pick<LigneSubvention, 'montantAttendu' | 'montantRecu' | 'dateEcheance'>,
  jour: string,
): { etat: EtatSubvention; joursRetard: number } {
  if (s.montantRecu.gte(s.montantAttendu)) return { etat: 'RECU', joursRetard: 0 };
  const echeance = versJour(s.dateEcheance);
  if (jour > echeance) {
    return {
      etat: 'EN_RETARD',
      joursRetard: Math.round((versDate(jour).getTime() - s.dateEcheance.getTime()) / JOUR_MS),
    };
  }
  return { etat: s.montantRecu.gt(0) ? 'PARTIEL' : 'A_VENIR', joursRetard: 0 };
}

/**
 * Suivi des subventions trimestrielles de l'État (chantier F-05) : montant
 * attendu par exercice et trimestre, réceptions constatées (versements
 * irréguliers, éventuellement partiels), écart et retards.
 *
 * - le montant reçu est tenu dans la transaction de chaque réception ou
 *   annulation, sous verrou optimiste (`version`) ;
 * - aucune suppression : une réception erronée est annulée avec motif ;
 * - **alertes** : aucun planificateur n'existe dans l'API (les relances des
 *   circuits C-04 sont aussi déclenchées par une route). `alerter` notifie
 *   les trimestres échus non reçus, au plus une fois par intervalle configuré ;
 *   `GET /subventions-trimestrielles/retards` permet la consultation.
 */
@Injectable()
export class SubventionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    @Inject(CONFIG_RECETTES) private readonly config: ConfigRecettes,
  ) {}

  rolesGestion(): readonly string[] {
    return this.config.rolesSubventions;
  }

  // ── Échéancier ───────────────────────────────────────────────────────────

  async creer(dto: CreerSubventionDto, user: Appelant): Promise<SubventionResponseDto> {
    this.verifierMontant(dto.montantAttendu);
    const echeance = dto.dateEcheance ?? finDeTrimestre(dto.exercice, dto.trimestre);
    this.verifierEcheance(dto.exercice, dto.trimestre, echeance);
    try {
      const cree = await this.prisma.$transaction(async (tx) => {
        const subvention = await tx.subventionTrimestrielle.create({
          data: {
            exercice: dto.exercice,
            trimestre: dto.trimestre,
            montantAttendu: new Prisma.Decimal(dto.montantAttendu),
            dateEcheance: versDate(echeance),
            observations: dto.observations ?? null,
            creeParId: user.id,
          },
          select: SUBVENTION_SELECT,
        });
        await this.audit.record(tx, {
          action: 'CREATE',
          entity: 'SubventionTrimestrielle',
          entityId: subvention.id,
          actorId: user.id,
          details: {
            exercice: subvention.exercice,
            trimestre: subvention.trimestre,
            montantAttendu: subvention.montantAttendu.toString(),
            dateEcheance: echeance,
          },
        });
        return subvention;
      }, OPTIONS_TX);
      return this.versDto(cree);
    } catch (erreur) {
      if (erreur instanceof Prisma.PrismaClientKnownRequestError && erreur.code === 'P2002') {
        throw new ConflictException(
          `Un montant attendu existe déjà pour le trimestre ${dto.trimestre} de ${dto.exercice} : le modifier`,
        );
      }
      throw erreur;
    }
  }

  async modifier(id: string, dto: ModifierSubventionDto, user: Appelant): Promise<SubventionResponseDto> {
    if (dto.montantAttendu !== undefined) this.verifierMontant(dto.montantAttendu);
    const modifie = await this.prisma.$transaction(async (tx) => {
      const actuel = await this.charger(tx, id, dto.version);
      const avant: Record<string, string | null> = {};
      const apres: Record<string, string | null> = {};
      const data: Prisma.SubventionTrimestrielleUpdateManyMutationInput = {};
      if (dto.montantAttendu !== undefined && !actuel.montantAttendu.equals(dto.montantAttendu)) {
        avant.montantAttendu = actuel.montantAttendu.toString();
        apres.montantAttendu = new Prisma.Decimal(dto.montantAttendu).toString();
        data.montantAttendu = new Prisma.Decimal(dto.montantAttendu);
      }
      if (dto.dateEcheance !== undefined && dto.dateEcheance !== versJour(actuel.dateEcheance)) {
        this.verifierEcheance(actuel.exercice, actuel.trimestre, dto.dateEcheance);
        avant.dateEcheance = versJour(actuel.dateEcheance);
        apres.dateEcheance = dto.dateEcheance;
        data.dateEcheance = versDate(dto.dateEcheance);
      }
      if (dto.observations !== undefined && dto.observations !== actuel.observations) {
        avant.observations = actuel.observations;
        apres.observations = dto.observations;
        data.observations = dto.observations;
      }
      const champs = Object.keys(apres);
      if (champs.length === 0) {
        throw new BadRequestException('Aucune modification par rapport à la subvention actuelle');
      }
      await this.incrementer(tx, id, dto.version, data);
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'SubventionTrimestrielle',
        entityId: id,
        actorId: user.id,
        details: { operation: 'modification', avant, apres },
      });
      return tx.subventionTrimestrielle.findUniqueOrThrow({ where: { id }, select: SUBVENTION_SELECT });
    }, OPTIONS_TX);
    return this.versDto(modifie);
  }

  // ── Réceptions ──────────────────────────────────────────────────────────

  async ajouterReception(id: string, dto: AjouterReceptionDto, user: Appelant): Promise<SubventionDetailDto> {
    this.verifierMontant(dto.montant);
    if (dto.dateReception > aujourdhui()) {
      throw new BadRequestException('La date de réception ne peut pas être dans le futur');
    }
    await this.prisma.$transaction(async (tx) => {
      const actuel = await this.charger(tx, id, dto.version);
      if (dto.ordreRecettesId) await this.verifierOrdre(tx, dto.ordreRecettesId, actuel.exercice);
      const montant = new Prisma.Decimal(dto.montant);
      const reception = await tx.receptionSubvention.create({
        data: {
          subventionId: id,
          dateReception: versDate(dto.dateReception),
          montant,
          ordreRecettesId: dto.ordreRecettesId ?? null,
          reference: dto.reference ?? null,
          observations: dto.observations ?? null,
          saisieParId: user.id,
        },
        select: { id: true },
      });
      await this.incrementer(tx, id, dto.version, { montantRecu: { increment: montant } });
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'SubventionTrimestrielle',
        entityId: id,
        actorId: user.id,
        details: {
          operation: 'reception',
          receptionId: reception.id,
          montant: montant.toString(),
          dateReception: dto.dateReception,
          ordreRecettesId: dto.ordreRecettesId ?? null,
        },
      });
    }, OPTIONS_TX);
    return this.detail(id);
  }

  async annulerReception(
    id: string,
    receptionId: string,
    dto: AnnulerReceptionDto,
    user: Appelant,
  ): Promise<SubventionDetailDto> {
    await this.prisma.$transaction(async (tx) => {
      await this.charger(tx, id, dto.version);
      const reception = await tx.receptionSubvention.findUnique({
        where: { id: receptionId },
        select: { subventionId: true, montant: true, annuleeLe: true },
      });
      if (!reception || reception.subventionId !== id) {
        throw new NotFoundException('Réception introuvable pour cette subvention');
      }
      const { count } = await tx.receptionSubvention.updateMany({
        where: { id: receptionId, annuleeLe: null },
        data: { annuleeLe: new Date(), annuleeParId: user.id, motifAnnulation: dto.motif },
      });
      if (count !== 1) throw new ConflictException('Réception déjà annulée');
      await this.incrementer(tx, id, dto.version, { montantRecu: { decrement: reception.montant } });
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'SubventionTrimestrielle',
        entityId: id,
        actorId: user.id,
        details: { operation: 'annulation-reception', receptionId, montant: reception.montant.toString() },
      });
    }, OPTIONS_TX);
    return this.detail(id);
  }

  // ── Lecture et suivi ─────────────────────────────────────────────────────

  async lister(query: ListSubventionsQueryDto): Promise<PaginatedSubventionsResponseDto> {
    const where: Prisma.SubventionTrimestrielleWhereInput =
      query.exercice !== undefined ? { exercice: query.exercice } : {};
    return this.page(where, query.page, query.limit, [{ exercice: 'desc' }, { trimestre: 'asc' }]);
  }

  /** Trimestres échus dont le montant reçu n'atteint pas l'attendu, du plus ancien au plus récent. */
  async retards(
    query: ListRetardsQueryDto,
    maintenant = new Date(),
  ): Promise<PaginatedSubventionsResponseDto> {
    return this.page(this.filtreRetard(maintenant, query.aAlerter === true), query.page, query.limit, [
      { dateEcheance: 'asc' },
      { id: 'asc' },
    ]);
  }

  async detail(id: string): Promise<SubventionDetailDto> {
    const subvention = await this.prisma.subventionTrimestrielle.findUnique({
      where: { id },
      select: {
        ...SUBVENTION_SELECT,
        receptions: { select: RECEPTION_SELECT, orderBy: [{ dateReception: 'asc' }, { createdAt: 'asc' }] },
      },
    });
    if (!subvention) throw new NotFoundException(MESSAGE_INTROUVABLE);
    const { receptions, ...ligne } = subvention;
    return { ...this.versDto(ligne), receptions: receptions.map((r) => this.versReception(r)) };
  }

  /** Attendu / reçu / écart par trimestre d'un exercice, et totaux. */
  async suivi(exercice: number, maintenant = new Date()): Promise<SuiviExerciceDto> {
    const lignes = await this.prisma.subventionTrimestrielle.findMany({
      where: { exercice },
      select: SUBVENTION_SELECT,
      orderBy: { trimestre: 'asc' },
    });
    const trimestres = [1, 2, 3, 4].map((trimestre) => {
      const ligne = lignes.find((l) => l.trimestre === trimestre);
      return { trimestre, subvention: ligne ? this.versDto(ligne, maintenant) : null };
    });
    const zero = new Prisma.Decimal(0);
    const totalAttendu = lignes.reduce((t, l) => t.add(l.montantAttendu), zero);
    const totalRecu = lignes.reduce((t, l) => t.add(l.montantRecu), zero);
    return {
      exercice,
      trimestres,
      totalAttendu: totalAttendu.toFixed(2),
      totalRecu: totalRecu.toFixed(2),
      totalEcart: totalAttendu.sub(totalRecu).toFixed(2),
      trimestresEnRetard: trimestres.filter((t) => t.subvention?.etat === 'EN_RETARD').length,
    };
  }

  // ── Alertes ─────────────────────────────────────────────────────────────

  /**
   * Notifie les rôles d'alerte pour chaque trimestre échu non entièrement
   * reçu, au plus une fois par `SUBVENTIONS_ALERTE_INTERVALLE_JOURS`. Une
   * transaction courte par trimestre ; un trimestre alerté entre-temps est
   * ignoré. Ne modifie pas la version (pas de conflit avec une saisie).
   */
  async alerter(acteurId: string | null, maintenant = new Date()): Promise<AlertesSubventionsResponseDto> {
    const candidates = await this.prisma.subventionTrimestrielle.findMany({
      where: this.filtreRetard(maintenant, true),
      select: SUBVENTION_SELECT,
      orderBy: [{ dateEcheance: 'asc' }, { id: 'asc' }],
      take: LOT_ALERTES,
    });
    const seuil = this.seuilAlerte(maintenant);
    let trimestresAlertes = 0;
    let envoyees = 0;
    for (const candidate of candidates) {
      const envoi = await this.prisma.$transaction(async (tx) => {
        const { count } = await tx.subventionTrimestrielle.updateMany({
          where: {
            id: candidate.id,
            OR: [{ derniereAlerteLe: null }, { derniereAlerteLe: { lt: seuil } }],
          },
          data: { alertes: { increment: 1 }, derniereAlerteLe: maintenant },
        });
        if (count !== 1) return null;
        const dto = this.versDto(candidate, maintenant);
        const comptes = await tx.utilisateur.findMany({
          where: {
            estActif: true,
            roles: { some: { role: { nomRole: { in: [...this.config.rolesAlerte] } } } },
          },
          select: { id: true },
        });
        const ids = comptes.map((c) => c.id).filter((idCompte) => idCompte !== acteurId);
        if (ids.length > 0) {
          await this.notifications.notifier(
            tx,
            {
              destinataireIds: ids,
              categorie: CategorieNotification.FINANCE,
              titre: `Subvention en retard : T${dto.trimestre} ${dto.exercice}`,
              message:
                `Échéance du ${dto.dateEcheance} dépassée de ${dto.joursRetard} jour(s) : ` +
                `${dto.montantRecu} GNF reçus sur ${dto.montantAttendu} attendus (écart ${dto.ecart}).`,
              lien: `/subventions-trimestrielles/${candidate.id}`,
              entity: 'SubventionTrimestrielle',
              entityId: candidate.id,
            },
            acteurId,
          );
        }
        await this.audit.record(tx, {
          action: 'UPDATE',
          entity: 'SubventionTrimestrielle',
          entityId: candidate.id,
          actorId: acteurId,
          details: { operation: 'alerte', alertes: candidate.alertes + 1, destinataires: ids.length },
        });
        return ids.length;
      }, OPTIONS_TX);
      if (envoi !== null) {
        trimestresAlertes += 1;
        envoyees += envoi;
      }
    }
    return { trimestresAlertes, notifications: envoyees };
  }

  // ── Outils ──────────────────────────────────────────────────────────────

  private seuilAlerte(maintenant: Date): Date {
    return new Date(maintenant.getTime() - this.config.alerteIntervalleJours * JOUR_MS);
  }

  /** Échéance passée (strictement avant aujourd'hui) et reçu inférieur à l'attendu. */
  private filtreRetard(maintenant: Date, aAlerter: boolean): Prisma.SubventionTrimestrielleWhereInput {
    const filtre: Prisma.SubventionTrimestrielleWhereInput = {
      dateEcheance: { lt: versDate(aujourdhui(maintenant)) },
      montantRecu: { lt: this.prisma.subventionTrimestrielle.fields.montantAttendu },
    };
    if (!aAlerter) return filtre;
    const seuil = this.seuilAlerte(maintenant);
    return { ...filtre, OR: [{ derniereAlerteLe: null }, { derniereAlerteLe: { lt: seuil } }] };
  }

  private async page(
    where: Prisma.SubventionTrimestrielleWhereInput,
    page: number,
    limit: number,
    orderBy: Prisma.SubventionTrimestrielleOrderByWithRelationInput[],
  ): Promise<PaginatedSubventionsResponseDto> {
    const [lignes, total] = await Promise.all([
      this.prisma.subventionTrimestrielle.findMany({
        where,
        select: SUBVENTION_SELECT,
        orderBy,
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.subventionTrimestrielle.count({ where }),
    ]);
    const maintenant = new Date();
    return {
      data: lignes.map((l) => this.versDto(l, maintenant)),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  private verifierMontant(montant: string): void {
    if (new Prisma.Decimal(montant).lte(0)) {
      throw new BadRequestException('Le montant doit être strictement positif');
    }
  }

  /** L'échéance ne précède pas le début du trimestre concerné. */
  private verifierEcheance(exercice: number, trimestre: number, echeance: string): void {
    if (echeance < debutDeTrimestre(exercice, trimestre)) {
      throw new BadRequestException(`L’échéance ne peut pas précéder le début du trimestre ${trimestre}`);
    }
  }

  /** Ordre de recettes rattachable : subvention de l'État, émis ou recouvré, même exercice. */
  private async verifierOrdre(tx: Tx, ordreId: string, exercice: number): Promise<void> {
    const ordre = await tx.ordreRecettes.findUnique({
      where: { id: ordreId },
      select: { origine: true, statut: true, exercice: true },
    });
    if (
      !ordre ||
      ordre.origine !== OrigineRecette.SUBVENTION_ETAT ||
      !STATUTS_ORDRE_RATTACHABLE.includes(ordre.statut) ||
      ordre.exercice !== exercice
    ) {
      throw new UnprocessableEntityException(
        'Ordre de recettes inconnu, ou pas une subvention de l’État émise ou recouvrée du même exercice',
      );
    }
  }

  private async charger(tx: Tx, id: string, version: number): Promise<LigneSubvention> {
    const subvention = await tx.subventionTrimestrielle.findUnique({
      where: { id },
      select: SUBVENTION_SELECT,
    });
    if (!subvention) throw new NotFoundException(MESSAGE_INTROUVABLE);
    if (subvention.version !== version) throw new ConflictException(MESSAGE_VERSION);
    return subvention;
  }

  /** Mise à jour conditionnée à la version lue : une requête rejouée échoue (409). */
  private async incrementer(
    tx: Tx,
    id: string,
    version: number,
    data: Prisma.SubventionTrimestrielleUpdateManyMutationInput,
  ): Promise<void> {
    const { count } = await tx.subventionTrimestrielle.updateMany({
      where: { id, version },
      data: { ...data, version: { increment: 1 } },
    });
    if (count !== 1) throw new ConflictException(MESSAGE_VERSION);
  }

  private versDto(l: LigneSubvention, maintenant = new Date()): SubventionResponseDto {
    const { etat, joursRetard } = etatSubvention(l, aujourdhui(maintenant));
    return {
      ...l,
      montantAttendu: l.montantAttendu.toFixed(2),
      montantRecu: l.montantRecu.toFixed(2),
      ecart: l.montantAttendu.sub(l.montantRecu).toFixed(2),
      dateEcheance: versJour(l.dateEcheance),
      etat,
      joursRetard,
    };
  }

  private versReception(r: LigneReception): ReceptionSubventionDto {
    return { ...r, dateReception: versJour(r.dateReception), montant: r.montant.toFixed(2) };
  }
}
