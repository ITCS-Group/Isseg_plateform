import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { CategorieNotification, Prisma, StatutEngagement, StatutMandat, StatutMarche } from '@prisma/client';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { AuditService } from '../../common/audit/audit.service';
import { PrismaService } from '../../database/prisma/prisma.service';
import { NotificationsService } from '../../notifications/notifications.service';
import { ACTEUR_SELECT } from '../common/acteur.dto';
import {
  AlertesMarchesResponseDto,
  AttribuerMarcheDto,
  CreerLignePlanDto,
  CreerMarcheDto,
  CreerPlanPassationDto,
  ExecuterMarcheDto,
  LignePlanResponseDto,
  LiquiderMarcheDto,
  ListMarchesQueryDto,
  ListPlansPassationQueryDto,
  MarcheDetailDto,
  MarcheResponseDto,
  ModifierLignePlanDto,
  ModifierPlanPassationDto,
  MotifMarcheDto,
  PaginatedLignesPlanResponseDto,
  PaginatedMarchesResponseDto,
  PaginatedPlansPassationResponseDto,
  PlanPassationDetailDto,
  PlanPassationResponseDto,
  ReceptionMarcheDto,
  RetardsMarchesQueryDto,
  TransitionMarcheDto,
} from './dto/marches.dto';
import { CONFIG_MARCHES, type ConfigMarches, type EtapeADelai } from './marches.config';

type Appelant = Pick<AuthenticatedUser, 'id' | 'roles'>;
type Tx = Prisma.TransactionClient;

const JOUR_MS = 24 * 60 * 60 * 1000;
/** Lot maximal d'alertes par déclenchement (une transaction courte par marché). */
const LOT_ALERTES = 200;

/** Étapes du cycle encore ouvertes : elles ont une échéance interne. */
export const STATUTS_EN_COURS: readonly StatutMarche[] = [
  StatutMarche.PLANIFIE,
  StatutMarche.EN_PASSATION,
  StatutMarche.ATTRIBUE,
  StatutMarche.EN_EXECUTION,
  StatutMarche.CONTROLE,
];
/** Nom de chaque étape dans les messages adressés aux utilisateurs. */
const LIBELLES_STATUT: Record<StatutMarche, string> = {
  PLANIFIE: 'Ouvert, à lancer',
  EN_PASSATION: 'En passation',
  ATTRIBUE: 'Attribué',
  EN_EXECUTION: 'En exécution',
  CONTROLE: 'En contrôle',
  LIQUIDE: 'Liquidé',
  INFRUCTUEUX: 'Infructueux',
  ANNULE: 'Annulé',
};
/** Fins anticipées : la ligne du plan peut recevoir un nouveau marché. */
const FINS_ANTICIPEES: readonly StatutMarche[] = [StatutMarche.INFRUCTUEUX, StatutMarche.ANNULE];
/** Engagements (F-02) qui ne peuvent plus porter un marché. */
const ENGAGEMENTS_CLOS: readonly StatutEngagement[] = [StatutEngagement.REJETE, StatutEngagement.ANNULE];

const PLAN_SELECT = {
  id: true,
  exercice: true,
  intitule: true,
  observations: true,
  createurId: true,
  version: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.PlanPassationSelect;

const LIGNE_SELECT = {
  id: true,
  planId: true,
  numeroLigne: true,
  objet: true,
  typeMarche: true,
  modePassation: true,
  montantEstime: true,
  dateLancementPrevue: true,
  dateAttributionPrevue: true,
  dateFinPrevue: true,
  observations: true,
  version: true,
  updatedAt: true,
} satisfies Prisma.LignePlanPassationSelect;

/** Marché le plus récent d'une ligne du plan. */
const DERNIER_MARCHE = {
  select: { id: true, statut: true },
  orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
  take: 1,
} satisfies Prisma.LignePlanPassation$marchesArgs;

const MARCHE_SELECT = {
  id: true,
  ligneId: true,
  reference: true,
  objet: true,
  statut: true,
  etapeDepuis: true,
  echeanceEtape: true,
  titulaire: true,
  montantAttribue: true,
  dateAttribution: true,
  engagementId: true,
  dateReception: true,
  motifCloture: true,
  alertes: true,
  derniereAlerteLe: true,
  createurId: true,
  version: true,
  updatedAt: true,
  ligne: {
    select: {
      id: true,
      numeroLigne: true,
      typeMarche: true,
      modePassation: true,
      montantEstime: true,
      dateLancementPrevue: true,
      plan: { select: { exercice: true } },
    },
  },
} satisfies Prisma.MarcheSelect;

type LigneMarche = Prisma.MarcheGetPayload<{ select: typeof MARCHE_SELECT }>;
type LignePlan = Prisma.LignePlanPassationGetPayload<{ select: typeof LIGNE_SELECT }>;

/** Transition d'un marché : étapes de départ admises, étape d'arrivée, effets. */
interface Transition {
  depuis: readonly StatutMarche[];
  vers: StatutMarche;
  /** Contrôles et données propres à la transition, lus dans la transaction. */
  preparer?: (tx: Tx, marche: LigneMarche) => Promise<Prisma.MarcheUncheckedUpdateManyInput | void>;
  /** Échéance imposée de l'étape d'arrivée (sinon délai configuré). */
  echeance?: Date;
  /** Écritures après le changement d'étape (même transaction). */
  apres?: (tx: Tx, marche: LigneMarche) => Promise<void>;
  motif?: string;
  details?: Prisma.InputJsonObject;
}

/** Machine chargée ou réseau lent : délais explicites plutôt que les 2 s par défaut de Prisma. */
const OPTIONS_TX = { timeout: 15_000, maxWait: 5_000 };
const MESSAGE_VERSION = 'Le marché a été modifié entre-temps : relire puis recommencer';

/** « AAAA-MM-JJ » → minuit UTC. */
function versDate(jour: string): Date {
  return new Date(`${jour}T00:00:00.000Z`);
}

/** Date seule renvoyée au client, sans fuseau. */
function versJour(date: Date | null): string | null {
  return date ? date.toISOString().slice(0, 10) : null;
}

/** Fin (exclue) d'une journée : une échéance « le 30 » est dépassée le 31 à 0 h UTC. */
function finDeJournee(jour: Date): Date {
  return new Date(jour.getTime() + JOUR_MS);
}

/** Dernier jour utile d'une échéance, au format français : un jour saisi expire à minuit, le lendemain. */
function dernierJour(echeance: Date | null): string {
  if (!echeance) return 'non fixée';
  const [annee, mois, jour] = new Date(echeance.getTime() - 1).toISOString().slice(0, 10).split('-');
  return `${jour}/${mois}/${annee}`;
}

function aujourdhui(maintenant: Date): Date {
  return versDate(maintenant.toISOString().slice(0, 10));
}

/**
 * Marchés publics (chantier F-06, REGLES § 6.3) :
 *
 * - **plan de passation** par exercice, lignes de marchés prévus (objet,
 *   type, mode de passation, montant estimé, dates prévisionnelles) ; types
 *   et modes contrôlés par des référentiels configurables, libres sinon ;
 * - **marché** rattaché à une ligne (au plus un en cours par ligne, sous
 *   verrou de la ligne) : PLANIFIE → EN_PASSATION → ATTRIBUE → EN_EXECUTION
 *   → CONTROLE (réception) → LIQUIDE (liquidations F-04 rattachées), ou
 *   INFRUCTUEUX (depuis la passation) / ANNULE, avec motif ;
 * - **chaque étape** : date d'entrée, échéance interne figée à l'entrée
 *   (délai configuré par étape, date prévue de lancement ou de fin
 *   d'exécution quand elle existe), historique, verrou `version`, audit dans
 *   la transaction ;
 * - **alertes de dépassement** : consultation paginée des retards et
 *   déclenchement manuel (aucun planificateur dans l'API), au plus une
 *   alerte par marché et par intervalle configuré.
 */
@Injectable()
export class MarchesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    @Inject(CONFIG_MARCHES) private readonly config: ConfigMarches,
  ) {}

  rolesGestion(): readonly string[] {
    return this.config.rolesGestion;
  }

  rolesLecture(): readonly string[] {
    return [...new Set([...this.config.rolesLecture, ...this.config.rolesGestion])];
  }

  // ── Plans de passation ───────────────────────────────────────────────────

  async creerPlan(dto: CreerPlanPassationDto, user: Appelant): Promise<PlanPassationResponseDto> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const plan = await tx.planPassation.create({
          data: {
            exercice: dto.exercice,
            intitule: dto.intitule,
            observations: dto.observations ?? null,
            createurId: user.id,
          },
          select: PLAN_SELECT,
        });
        await this.audit.record(tx, {
          action: 'CREATE',
          entity: 'PlanPassation',
          entityId: plan.id,
          actorId: user.id,
          details: { exercice: plan.exercice },
        });
        return plan;
      }, OPTIONS_TX);
    } catch (erreur) {
      if (this.estDoublon(erreur)) {
        throw new ConflictException(`Un plan de passation existe déjà pour l’exercice ${dto.exercice}`);
      }
      throw erreur;
    }
  }

  async listerPlans(query: ListPlansPassationQueryDto): Promise<PaginatedPlansPassationResponseDto> {
    const where: Prisma.PlanPassationWhereInput = query.exercice ? { exercice: query.exercice } : {};
    const { page, limit } = query;
    const [data, total] = await Promise.all([
      this.prisma.planPassation.findMany({
        where,
        select: PLAN_SELECT,
        orderBy: [{ exercice: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.planPassation.count({ where }),
    ]);
    return { data, meta: { total, page, limit, totalPages: Math.ceil(total / limit) } };
  }

  async detailPlan(id: string): Promise<PlanPassationDetailDto> {
    const [plan, agregat] = await Promise.all([
      this.prisma.planPassation.findUnique({ where: { id }, select: PLAN_SELECT }),
      this.prisma.lignePlanPassation.aggregate({
        where: { planId: id },
        _count: { _all: true },
        _sum: { montantEstime: true },
      }),
    ]);
    if (!plan) throw new NotFoundException('Plan de passation introuvable');
    return {
      ...plan,
      nombreLignes: agregat._count._all,
      montantEstimeTotal: (agregat._sum.montantEstime ?? new Prisma.Decimal(0)).toFixed(2),
    };
  }

  async modifierPlan(
    id: string,
    dto: ModifierPlanPassationDto,
    user: Appelant,
  ): Promise<PlanPassationResponseDto> {
    const data: Prisma.PlanPassationUpdateManyMutationInput = {};
    if (dto.intitule !== undefined) data.intitule = dto.intitule;
    if (dto.observations !== undefined) data.observations = dto.observations;
    const champs = Object.keys(data);
    if (champs.length === 0) throw new BadRequestException('Aucune modification demandée');
    return this.prisma.$transaction(async (tx) => {
      const { count } = await tx.planPassation.updateMany({
        where: { id, version: dto.version },
        data: { ...data, version: { increment: 1 } },
      });
      if (count !== 1) {
        const existe = await tx.planPassation.count({ where: { id } });
        if (!existe) throw new NotFoundException('Plan de passation introuvable');
        throw new ConflictException('Le plan a été modifié entre-temps : relire puis recommencer');
      }
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'PlanPassation',
        entityId: id,
        actorId: user.id,
        details: { champs },
      });
      return tx.planPassation.findUniqueOrThrow({ where: { id }, select: PLAN_SELECT });
    }, OPTIONS_TX);
  }

  // ── Lignes du plan ───────────────────────────────────────────────────────

  /** Avec une clé d'idempotence, un ajout renvoyé (réponse perdue) rend la ligne déjà créée. */
  async ajouterLigne(planId: string, dto: CreerLignePlanDto, user: Appelant): Promise<LignePlanResponseDto> {
    const cle = dto.cleIdempotence;
    if (!cle) return this.creerLigne(planId, dto, user);
    const deja = await this.rejouerLigne(cle, planId, user);
    if (deja) return deja;
    try {
      return await this.creerLigne(planId, dto, user);
    } catch (erreur) {
      // Deux envois simultanés de la même clé : le second rend la ligne du premier.
      const rejouee = this.estDoublon(erreur) ? await this.rejouerLigne(cle, planId, user) : null;
      if (rejouee) return rejouee;
      throw erreur;
    }
  }

  private async rejouerLigne(
    cle: string,
    planId: string,
    user: Appelant,
  ): Promise<LignePlanResponseDto | null> {
    const existante = await this.prisma.lignePlanPassation.findUnique({
      where: { cleIdempotence: cle },
      select: { ...LIGNE_SELECT, createurId: true, marches: DERNIER_MARCHE },
    });
    if (!existante) return null;
    const { createurId, marches, ...ligne } = existante;
    if (createurId !== user.id || ligne.planId !== planId) {
      throw new ConflictException('Clé d’idempotence déjà utilisée pour une autre ligne');
    }
    return this.ligneVersDto(ligne, marches[0] ?? null);
  }

  private async creerLigne(
    planId: string,
    dto: CreerLignePlanDto,
    user: Appelant,
  ): Promise<LignePlanResponseDto> {
    this.verifierReferentiels(dto.typeMarche, dto.modePassation);
    const montant = this.montantPositif(dto.montantEstime);
    const dates = {
      dateLancementPrevue: dto.dateLancementPrevue ? versDate(dto.dateLancementPrevue) : null,
      dateAttributionPrevue: dto.dateAttributionPrevue ? versDate(dto.dateAttributionPrevue) : null,
      dateFinPrevue: dto.dateFinPrevue ? versDate(dto.dateFinPrevue) : null,
    };
    this.verifierOrdreDates(dates);
    const ligne = await this.prisma.$transaction(async (tx) => {
      // Verrou du plan : deux ajouts simultanés ne prennent pas le même rang.
      const verrou = await tx.$queryRaw<{ id: string }[]>`
        SELECT "id" FROM "PlanPassation" WHERE "id" = ${planId} FOR UPDATE`;
      if (verrou.length === 0) throw new NotFoundException('Plan de passation introuvable');
      const { _max } = await tx.lignePlanPassation.aggregate({
        where: { planId },
        _max: { numeroLigne: true },
      });
      const creee = await tx.lignePlanPassation.create({
        data: {
          planId,
          numeroLigne: (_max.numeroLigne ?? 0) + 1,
          objet: dto.objet,
          typeMarche: dto.typeMarche,
          modePassation: dto.modePassation,
          montantEstime: montant,
          ...dates,
          observations: dto.observations ?? null,
          createurId: user.id,
          cleIdempotence: dto.cleIdempotence ?? null,
        },
        select: LIGNE_SELECT,
      });
      await this.audit.record(tx, {
        action: 'CREATE',
        entity: 'LignePlanPassation',
        entityId: creee.id,
        actorId: user.id,
        details: {
          planId,
          numeroLigne: creee.numeroLigne,
          typeMarche: creee.typeMarche,
          modePassation: creee.modePassation,
          montantEstime: creee.montantEstime.toFixed(2),
        },
      });
      return creee;
    }, OPTIONS_TX);
    return this.ligneVersDto(ligne, null);
  }

  async listerLignes(
    planId: string,
    query: ListPlansPassationQueryDto,
  ): Promise<PaginatedLignesPlanResponseDto> {
    const plan = await this.prisma.planPassation.count({ where: { id: planId } });
    if (!plan) throw new NotFoundException('Plan de passation introuvable');
    const { page, limit } = query;
    const [lignes, total] = await Promise.all([
      this.prisma.lignePlanPassation.findMany({
        where: { planId },
        select: {
          ...LIGNE_SELECT,
          marches: DERNIER_MARCHE,
        },
        orderBy: [{ numeroLigne: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.lignePlanPassation.count({ where: { planId } }),
    ]);
    return {
      data: lignes.map(({ marches, ...l }) => this.ligneVersDto(l, marches[0] ?? null)),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  async modifierLigne(
    planId: string,
    ligneId: string,
    dto: ModifierLignePlanDto,
    user: Appelant,
  ): Promise<LignePlanResponseDto> {
    const data: Prisma.LignePlanPassationUpdateManyMutationInput = {};
    if (dto.objet !== undefined) data.objet = dto.objet;
    if (dto.typeMarche !== undefined) data.typeMarche = dto.typeMarche;
    if (dto.modePassation !== undefined) data.modePassation = dto.modePassation;
    if (dto.montantEstime !== undefined) data.montantEstime = this.montantPositif(dto.montantEstime);
    for (const champ of ['dateLancementPrevue', 'dateAttributionPrevue', 'dateFinPrevue'] as const) {
      const valeur = dto[champ];
      if (valeur !== undefined) data[champ] = valeur === null ? null : versDate(valeur);
    }
    if (dto.observations !== undefined) data.observations = dto.observations;
    const champs = Object.keys(data);
    if (champs.length === 0) throw new BadRequestException('Aucune modification demandée');
    this.verifierReferentiels(dto.typeMarche, dto.modePassation);

    const apres = await this.prisma.$transaction(async (tx) => {
      const ligne = await tx.lignePlanPassation.findFirst({
        where: { id: ligneId, planId },
        select: LIGNE_SELECT,
      });
      if (!ligne) throw new NotFoundException('Ligne du plan introuvable');
      if (ligne.version !== dto.version) {
        throw new ConflictException('La ligne a été modifiée entre-temps : relire puis recommencer');
      }
      this.verifierOrdreDates({
        dateLancementPrevue: this.fusion(data.dateLancementPrevue, ligne.dateLancementPrevue),
        dateAttributionPrevue: this.fusion(data.dateAttributionPrevue, ligne.dateAttributionPrevue),
        dateFinPrevue: this.fusion(data.dateFinPrevue, ligne.dateFinPrevue),
      });
      const { count } = await tx.lignePlanPassation.updateMany({
        where: { id: ligneId, version: dto.version },
        data: { ...data, version: { increment: 1 } },
      });
      if (count !== 1) {
        throw new ConflictException('La ligne a été modifiée entre-temps : relire puis recommencer');
      }
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'LignePlanPassation',
        entityId: ligneId,
        actorId: user.id,
        details: { planId, champs },
      });
      return tx.lignePlanPassation.findUniqueOrThrow({
        where: { id: ligneId },
        select: {
          ...LIGNE_SELECT,
          marches: { select: { id: true, statut: true }, orderBy: [{ createdAt: 'desc' }], take: 1 },
        },
      });
    }, OPTIONS_TX);
    const { marches, ...ligne } = apres;
    return this.ligneVersDto(ligne, marches[0] ?? null);
  }

  // ── Marchés ──────────────────────────────────────────────────────────────

  async creerMarche(
    dto: CreerMarcheDto,
    user: Appelant,
    maintenant = new Date(),
  ): Promise<MarcheResponseDto> {
    try {
      const cree = await this.prisma.$transaction(async (tx) => {
        // Verrou de la ligne : deux créations simultanées ne donnent pas deux marchés en cours.
        await tx.$queryRaw`SELECT "id" FROM "LignePlanPassation" WHERE "id" = ${dto.ligneId} FOR UPDATE`;
        const ligne = await tx.lignePlanPassation.findUnique({
          where: { id: dto.ligneId },
          select: { id: true, objet: true, dateLancementPrevue: true },
        });
        if (!ligne) throw new UnprocessableEntityException('Ligne du plan de passation inconnue');
        const existant = await tx.marche.findFirst({
          where: { ligneId: ligne.id, statut: { notIn: [...FINS_ANTICIPEES] } },
          select: { statut: true },
        });
        if (existant) {
          throw new ConflictException(
            `La ligne porte déjà un marché au statut ${existant.statut} : ` +
              'un nouveau marché n’est possible qu’après un marché infructueux ou annulé',
          );
        }
        const echeance = ligne.dateLancementPrevue
          ? finDeJournee(ligne.dateLancementPrevue)
          : this.echeanceParDelai(StatutMarche.PLANIFIE, maintenant);
        const marche = await tx.marche.create({
          data: {
            ligneId: ligne.id,
            reference: dto.reference ?? null,
            objet: dto.objet ?? ligne.objet,
            etapeDepuis: maintenant,
            echeanceEtape: echeance,
            createurId: user.id,
          },
          select: MARCHE_SELECT,
        });
        await this.historiser(tx, marche.id, null, StatutMarche.PLANIFIE, echeance, user);
        await this.audit.record(tx, {
          action: 'CREATE',
          entity: 'Marche',
          entityId: marche.id,
          actorId: user.id,
          details: { ligneId: ligne.id, reference: marche.reference, echeance: echeance.toISOString() },
        });
        return marche;
      }, OPTIONS_TX);
      return this.versDto(cree, maintenant);
    } catch (erreur) {
      if (this.estDoublon(erreur)) throw new ConflictException('Référence de marché déjà utilisée');
      throw erreur;
    }
  }

  lancerPassation(id: string, dto: TransitionMarcheDto, user: Appelant): Promise<MarcheResponseDto> {
    return this.transition(id, dto.version, user, {
      depuis: [StatutMarche.PLANIFIE],
      vers: StatutMarche.EN_PASSATION,
      details: this.observations(dto),
    });
  }

  async attribuer(
    id: string,
    dto: AttribuerMarcheDto,
    user: Appelant,
    maintenant = new Date(),
  ): Promise<MarcheResponseDto> {
    const montant = this.montantPositif(dto.montantAttribue);
    const dateAttribution = dto.dateAttribution ? versDate(dto.dateAttribution) : aujourdhui(maintenant);
    return this.transition(
      id,
      dto.version,
      user,
      {
        depuis: [StatutMarche.EN_PASSATION],
        vers: StatutMarche.ATTRIBUE,
        preparer: async (_tx, marche) => {
          if (dto.reference && marche.reference && marche.reference !== dto.reference) {
            throw new ConflictException('Le marché a déjà une référence : elle ne se remplace pas ici');
          }
          return {
            titulaire: dto.titulaire,
            montantAttribue: montant,
            dateAttribution,
            ...(dto.reference && !marche.reference ? { reference: dto.reference } : {}),
          };
        },
        details: {
          titulaire: dto.titulaire,
          montantAttribue: montant.toFixed(2),
          dateAttribution: versJour(dateAttribution),
          ...this.observations(dto),
        },
      },
      maintenant,
    );
  }

  demarrerExecution(
    id: string,
    dto: ExecuterMarcheDto,
    user: Appelant,
    maintenant = new Date(),
  ): Promise<MarcheResponseDto> {
    return this.transition(
      id,
      dto.version,
      user,
      {
        depuis: [StatutMarche.ATTRIBUE],
        vers: StatutMarche.EN_EXECUTION,
        echeance: dto.dateFinExecution ? finDeJournee(versDate(dto.dateFinExecution)) : undefined,
        preparer: async (tx) => {
          if (!dto.engagementId) return;
          const engagement = await tx.engagementDepense.findUnique({
            where: { id: dto.engagementId },
            select: { statut: true },
          });
          if (!engagement) throw new UnprocessableEntityException('Engagement de dépense inconnu');
          if (ENGAGEMENTS_CLOS.includes(engagement.statut)) {
            throw new ConflictException(
              `Un engagement au statut ${engagement.statut} ne peut pas porter un marché`,
            );
          }
          return { engagementId: dto.engagementId };
        },
        details: {
          engagementId: dto.engagementId ?? null,
          dateFinExecution: dto.dateFinExecution ?? null,
          ...this.observations(dto),
        },
      },
      maintenant,
    );
  }

  async receptionner(
    id: string,
    dto: ReceptionMarcheDto,
    user: Appelant,
    maintenant = new Date(),
  ): Promise<MarcheResponseDto> {
    const dateReception = dto.dateReception ? versDate(dto.dateReception) : aujourdhui(maintenant);
    return this.transition(
      id,
      dto.version,
      user,
      {
        depuis: [StatutMarche.EN_EXECUTION],
        vers: StatutMarche.CONTROLE,
        preparer: async () => ({ dateReception }),
        details: { dateReception: versJour(dateReception), ...this.observations(dto) },
      },
      maintenant,
    );
  }

  liquider(id: string, dto: LiquiderMarcheDto, user: Appelant): Promise<MarcheResponseDto> {
    const ids = dto.liquidationIds ?? [];
    return this.transition(id, dto.version, user, {
      depuis: [StatutMarche.CONTROLE],
      vers: StatutMarche.LIQUIDE,
      preparer: async (tx, marche) => {
        if (ids.length === 0) return;
        const liquidations = await tx.liquidationDepense.findMany({
          where: { id: { in: ids } },
          select: {
            id: true,
            numero: true,
            engagementId: true,
            mandat: { select: { statut: true } },
            marche: { select: { marcheId: true } },
          },
        });
        if (liquidations.length !== ids.length)
          throw new UnprocessableEntityException('Liquidation inconnue');
        for (const l of liquidations) {
          if (l.mandat?.statut === StatutMandat.ANNULE) {
            throw new ConflictException(`Le mandat de la liquidation ${l.numero} est annulé`);
          }
          if (l.marche) {
            throw new ConflictException(`La liquidation ${l.numero} est déjà rattachée à un marché`);
          }
          if (marche.engagementId && l.engagementId !== marche.engagementId) {
            throw new UnprocessableEntityException(
              `La liquidation ${l.numero} ne porte pas sur l’engagement du marché`,
            );
          }
        }
      },
      apres: async (tx, marche) => {
        if (ids.length === 0) return;
        await tx.marcheLiquidation.createMany({
          data: ids.map((liquidationId) => ({ marcheId: marche.id, liquidationId })),
        });
      },
      details: { liquidationIds: ids, ...this.observations(dto) },
    });
  }

  declarerInfructueux(id: string, dto: MotifMarcheDto, user: Appelant): Promise<MarcheResponseDto> {
    return this.transition(id, dto.version, user, {
      depuis: [StatutMarche.EN_PASSATION],
      vers: StatutMarche.INFRUCTUEUX,
      preparer: async () => ({ motifCloture: dto.motif }),
      motif: dto.motif,
    });
  }

  annuler(id: string, dto: MotifMarcheDto, user: Appelant): Promise<MarcheResponseDto> {
    return this.transition(id, dto.version, user, {
      depuis: STATUTS_EN_COURS,
      vers: StatutMarche.ANNULE,
      preparer: async () => ({ motifCloture: dto.motif }),
      motif: dto.motif,
    });
  }

  // ── Lecture ──────────────────────────────────────────────────────────────

  async listerMarches(
    query: ListMarchesQueryDto,
    maintenant = new Date(),
  ): Promise<PaginatedMarchesResponseDto> {
    const filtres: Prisma.MarcheWhereInput[] = [];
    if (query.statut) filtres.push({ statut: query.statut });
    if (query.ligneId) filtres.push({ ligneId: query.ligneId });
    if (query.exercice) filtres.push({ ligne: { is: { plan: { is: { exercice: query.exercice } } } } });
    if (query.enRetard === true) filtres.push(this.whereEnRetard(maintenant));
    if (query.enRetard === false) filtres.push({ NOT: this.whereEnRetard(maintenant) });
    if (query.q) {
      const contient = { contains: query.q, mode: 'insensitive' as const };
      filtres.push({ OR: [{ reference: contient }, { objet: contient }, { titulaire: contient }] });
    }
    const where: Prisma.MarcheWhereInput = filtres.length > 0 ? { AND: filtres } : {};
    return this.page(where, [{ createdAt: 'desc' }, { id: 'asc' }], query, maintenant);
  }

  /** Marchés dont l'échéance de l'étape est dépassée, les plus anciens retards d'abord. */
  async retards(
    query: RetardsMarchesQueryDto,
    maintenant = new Date(),
  ): Promise<PaginatedMarchesResponseDto> {
    const filtres: Prisma.MarcheWhereInput[] = [this.whereEnRetard(maintenant)];
    if (query.statut) filtres.push({ statut: query.statut });
    return this.page({ AND: filtres }, [{ echeanceEtape: 'asc' }, { id: 'asc' }], query, maintenant);
  }

  async detail(id: string, maintenant = new Date()): Promise<MarcheDetailDto> {
    const marche = await this.prisma.marche.findUnique({ where: { id }, select: MARCHE_SELECT });
    if (!marche) throw new NotFoundException('Marché introuvable');
    const [historique, liens] = await Promise.all([
      this.prisma.historiqueMarche.findMany({
        where: { marcheId: id },
        select: {
          id: true,
          statutAvant: true,
          statutApres: true,
          echeance: true,
          motif: true,
          details: true,
          acteurId: true,
          acteur: { select: ACTEUR_SELECT },
          createdAt: true,
        },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      }),
      this.prisma.marcheLiquidation.findMany({
        where: { marcheId: id },
        select: {
          liquidation: {
            select: { id: true, numero: true, montant: true, mandat: { select: { statut: true } } },
          },
        },
        orderBy: [{ createdAt: 'asc' }, { liquidationId: 'asc' }],
      }),
    ]);
    return {
      ...this.versDto(marche, maintenant),
      historique,
      liquidations: liens.map(({ liquidation: l }) => ({
        id: l.id,
        numero: l.numero,
        montant: l.montant.toFixed(2),
        statutMandat: l.mandat?.statut ?? null,
      })),
    };
  }

  // ── Alertes de dépassement ───────────────────────────────────────────────

  /**
   * Alerte les gestionnaires des marchés (et l'auteur du marché) pour chaque
   * marché dont l'échéance de l'étape est dépassée, au plus une fois par
   * `MARCHES_ALERTE_INTERVALLE_JOURS`. Une transaction courte par marché ; un
   * marché qui a changé d'étape entre-temps est ignoré. Ne modifie pas la
   * version du marché : une alerte ne fait pas échouer une transition.
   * `acteurId` nul : passage automatique (`finance/alertes`).
   */
  async alerter(acteurId: string | null, maintenant = new Date()): Promise<AlertesMarchesResponseDto> {
    const seuil = new Date(maintenant.getTime() - this.config.alerteIntervalleJours * JOUR_MS);
    const pasAlerteRecente: Prisma.MarcheWhereInput = {
      OR: [{ derniereAlerteLe: null }, { derniereAlerteLe: { lte: seuil } }],
    };
    const candidats = await this.prisma.marche.findMany({
      where: { AND: [this.whereEnRetard(maintenant), pasAlerteRecente] },
      select: MARCHE_SELECT,
      orderBy: [{ echeanceEtape: 'asc' }, { id: 'asc' }],
      take: LOT_ALERTES,
    });
    if (candidats.length === 0) return { alertes: 0, notifications: 0 };
    const gestionnaires = await this.comptesDesRoles(this.prisma, this.config.rolesGestion);
    let alertes = 0;
    let notifications = 0;
    for (const candidat of candidats) {
      const envoyees = await this.prisma.$transaction(async (tx) => {
        const { count } = await tx.marche.updateMany({
          where: {
            AND: [
              { id: candidat.id, statut: candidat.statut, etapeDepuis: candidat.etapeDepuis },
              pasAlerteRecente,
            ],
          },
          data: { alertes: { increment: 1 }, derniereAlerteLe: maintenant },
        });
        if (count !== 1) return null;
        const joursRetard = this.joursRetard(candidat, maintenant);
        const ids = await this.notifications.notifier(
          tx,
          {
            destinataireIds: [...gestionnaires, candidat.createurId],
            categorie: CategorieNotification.FINANCE,
            titre: `Délai dépassé — marché ${candidat.reference ?? candidat.objet}`.slice(0, 200),
            message: (
              `${candidat.objet} : étape « ${LIBELLES_STATUT[candidat.statut]} » en retard de ${joursRetard} jour(s) ` +
              `(échéance du ${dernierJour(candidat.echeanceEtape)}).`
            ).slice(0, 2000),
            lien: `/marches/${candidat.id}`,
            entity: 'Marche',
            entityId: candidat.id,
          },
          acteurId,
        );
        await this.audit.record(tx, {
          action: 'UPDATE',
          entity: 'Marche',
          entityId: candidat.id,
          actorId: acteurId,
          details: {
            operation: 'alerte_depassement',
            statut: candidat.statut,
            joursRetard,
            alertes: candidat.alertes + 1,
          },
        });
        return ids.length;
      }, OPTIONS_TX);
      if (envoyees !== null) {
        alertes += 1;
        notifications += envoyees;
      }
    }
    return { alertes, notifications };
  }

  // ── Outils ───────────────────────────────────────────────────────────────

  private async transition(
    id: string,
    version: number,
    user: Appelant,
    t: Transition,
    maintenant = new Date(),
  ): Promise<MarcheResponseDto> {
    try {
      const apres = await this.prisma.$transaction(async (tx) => {
        const marche = await tx.marche.findUnique({ where: { id }, select: MARCHE_SELECT });
        if (!marche) throw new NotFoundException('Marché introuvable');
        if (!t.depuis.includes(marche.statut)) {
          throw new ConflictException(
            `Un marché au statut ${marche.statut} ne peut pas passer à ${t.vers} ` +
              `(attendu : ${t.depuis.join(' ou ')})`,
          );
        }
        if (marche.version !== version) throw new ConflictException(MESSAGE_VERSION);
        const data = (await t.preparer?.(tx, marche)) ?? {};
        const echeance = STATUTS_EN_COURS.includes(t.vers)
          ? (t.echeance ?? this.echeanceParDelai(t.vers as EtapeADelai, maintenant))
          : null;
        const { count } = await tx.marche.updateMany({
          where: { id, version, statut: marche.statut },
          data: {
            ...data,
            statut: t.vers,
            etapeDepuis: maintenant,
            echeanceEtape: echeance,
            alertes: 0,
            derniereAlerteLe: null,
            version: { increment: 1 },
          },
        });
        if (count !== 1) throw new ConflictException(MESSAGE_VERSION);
        await t.apres?.(tx, marche);
        await this.historiser(tx, id, marche.statut, t.vers, echeance, user, t.motif, t.details);
        await this.audit.record(tx, {
          action: 'UPDATE',
          entity: 'Marche',
          entityId: id,
          actorId: user.id,
          details: {
            operation: 'transition',
            statutAvant: marche.statut,
            statut: t.vers,
            echeance: echeance?.toISOString() ?? null,
            ...(t.details ?? {}),
          },
        });
        return tx.marche.findUniqueOrThrow({ where: { id }, select: MARCHE_SELECT });
      }, OPTIONS_TX);
      return this.versDto(apres, maintenant);
    } catch (erreur) {
      if (this.estDoublon(erreur)) {
        throw new ConflictException('Référence de marché ou liquidation déjà utilisée');
      }
      throw erreur;
    }
  }

  private async page(
    where: Prisma.MarcheWhereInput,
    orderBy: Prisma.MarcheOrderByWithRelationInput[],
    query: { page: number; limit: number },
    maintenant: Date,
  ): Promise<PaginatedMarchesResponseDto> {
    const { page, limit } = query;
    const [lignes, total] = await Promise.all([
      this.prisma.marche.findMany({
        where,
        select: MARCHE_SELECT,
        orderBy,
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.marche.count({ where }),
    ]);
    return {
      data: lignes.map((m) => this.versDto(m, maintenant)),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  private whereEnRetard(maintenant: Date): Prisma.MarcheWhereInput {
    return { statut: { in: [...STATUTS_EN_COURS] }, echeanceEtape: { lt: maintenant } };
  }

  private echeanceParDelai(etape: EtapeADelai, maintenant: Date): Date {
    return new Date(maintenant.getTime() + this.config.delaisJours[etape] * JOUR_MS);
  }

  private joursRetard(m: Pick<LigneMarche, 'statut' | 'echeanceEtape'>, maintenant: Date): number {
    if (!STATUTS_EN_COURS.includes(m.statut) || !m.echeanceEtape || m.echeanceEtape >= maintenant) return 0;
    return Math.ceil((maintenant.getTime() - m.echeanceEtape.getTime()) / JOUR_MS);
  }

  private verifierReferentiels(typeMarche?: string, modePassation?: string): void {
    const { types, modesPassation } = this.config;
    if (typeMarche !== undefined && types.length > 0 && !types.includes(typeMarche)) {
      throw new UnprocessableEntityException(`Type de marché inconnu (attendu : ${types.join(', ')})`);
    }
    if (modePassation !== undefined && modesPassation.length > 0 && !modesPassation.includes(modePassation)) {
      throw new UnprocessableEntityException(
        `Mode de passation inconnu (attendu : ${modesPassation.join(', ')})`,
      );
    }
  }

  private verifierOrdreDates(d: {
    dateLancementPrevue: Date | null;
    dateAttributionPrevue: Date | null;
    dateFinPrevue: Date | null;
  }): void {
    const suite = [d.dateLancementPrevue, d.dateAttributionPrevue, d.dateFinPrevue].filter(
      (x): x is Date => x !== null,
    );
    if (suite.some((date, i) => i > 0 && date < suite[i - 1])) {
      throw new BadRequestException(
        'Dates prévisionnelles incohérentes : lancement ≤ attribution ≤ fin d’exécution attendu',
      );
    }
  }

  private fusion(nouvelle: unknown, actuelle: Date | null): Date | null {
    return nouvelle === undefined ? actuelle : (nouvelle as Date | null);
  }

  private montantPositif(valeur: string): Prisma.Decimal {
    const montant = new Prisma.Decimal(valeur);
    if (montant.lte(0)) throw new BadRequestException('Le montant doit être strictement positif');
    return montant;
  }

  private observations(dto: { observations?: string }): Prisma.InputJsonObject {
    return dto.observations ? { observations: dto.observations } : {};
  }

  private estDoublon(erreur: unknown): boolean {
    return erreur instanceof Prisma.PrismaClientKnownRequestError && erreur.code === 'P2002';
  }

  private async historiser(
    tx: Tx,
    marcheId: string,
    statutAvant: StatutMarche | null,
    statutApres: StatutMarche,
    echeance: Date | null,
    user: Appelant,
    motif: string | null = null,
    details?: Prisma.InputJsonObject,
  ): Promise<void> {
    await tx.historiqueMarche.create({
      data: { marcheId, statutAvant, statutApres, echeance, motif, details, acteurId: user.id },
    });
  }

  private async comptesDesRoles(client: Tx, roles: readonly string[]): Promise<string[]> {
    const comptes = await client.utilisateur.findMany({
      where: { estActif: true, roles: { some: { role: { nomRole: { in: [...roles] } } } } },
      select: { id: true },
    });
    return comptes.map((c) => c.id);
  }

  private ligneVersDto(
    l: LignePlan,
    marche: { id: string; statut: StatutMarche } | null,
  ): LignePlanResponseDto {
    return {
      ...l,
      montantEstime: l.montantEstime.toFixed(2),
      dateLancementPrevue: versJour(l.dateLancementPrevue),
      dateAttributionPrevue: versJour(l.dateAttributionPrevue),
      dateFinPrevue: versJour(l.dateFinPrevue),
      marche,
    };
  }

  private versDto(m: LigneMarche, maintenant: Date): MarcheResponseDto {
    const { ligne, ...reste } = m;
    const joursRetard = this.joursRetard(m, maintenant);
    return {
      ...reste,
      ligne: {
        id: ligne.id,
        numeroLigne: ligne.numeroLigne,
        typeMarche: ligne.typeMarche,
        modePassation: ligne.modePassation,
        montantEstime: ligne.montantEstime.toFixed(2),
        exercice: ligne.plan.exercice,
      },
      enRetard: joursRetard > 0,
      joursRetard,
      montantAttribue: m.montantAttribue?.toFixed(2) ?? null,
      dateAttribution: versJour(m.dateAttribution),
      dateReception: versJour(m.dateReception),
    };
  }
}
