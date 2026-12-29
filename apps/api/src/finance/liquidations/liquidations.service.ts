import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  OnModuleInit,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ActionMandat, CategorieNotification, Prisma, StatutEngagement, StatutMandat } from '@prisma/client';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { AuditService } from '../../common/audit/audit.service';
import { PrismaService } from '../../database/prisma/prisma.service';
import { DocumentsService } from '../../documents/documents.service';
import { NumerotationService } from '../../documents/numerotation.service';
import { NotificationsService } from '../../notifications/notifications.service';
import { ACTEUR_SELECT } from '../common/acteur.dto';
import {
  AnnulerMandatDto,
  CreerLiquidationDto,
  LiquidationDetailDto,
  LiquidationResponseDto,
  ListLiquidationsQueryDto,
  PaginatedLiquidationsResponseDto,
  PayerMandatDto,
  VersionMandatDto,
} from './dto/liquidations.dto';
import { construireDonneesBon, MODELE_LIQUIDATION } from './donnees-bon';
import { CONFIG_LIQUIDATIONS, type ConfigLiquidations } from './liquidations.config';

type Appelant = Pick<AuthenticatedUser, 'id' | 'roles'>;
type Tx = Prisma.TransactionClient;

/**
 * Registre de numérotation (B-06a) des bons de liquidation, créé par
 * l'administrateur (`POST /registres-numerotation`, préfixe au choix, ex.
 * LIQ) : aucun n'est créé par le seed.
 */
export const REGISTRE_LIQUIDATIONS = 'LIQUIDATIONS';

/** Objet métier du bon (`DocumentGenere.entity`), même vocabulaire que l'audit. */
const ENTITE_LIQUIDATION = 'LiquidationDepense';

/** Seul état de F-02 à partir duquel une liquidation est possible. */
export const STATUT_ENGAGEMENT_LIQUIDABLE = StatutEngagement.PRIS_EN_CHARGE;

/** Mandats en attente d'une action de l'agence comptable. */
const STATUTS_EN_COURS: readonly StatutMandat[] = [StatutMandat.EN_PREPARATION, StatutMandat.PRET_A_PAYER];

const MANDAT_SELECT = {
  id: true,
  statut: true,
  referencePaiement: true,
  datePaiement: true,
  motifAnnulation: true,
  version: true,
  updatedAt: true,
} satisfies Prisma.MandatPaiementSelect;

const ENGAGEMENT_RESUME_SELECT = {
  id: true,
  numero: true,
  objet: true,
  beneficiaire: true,
} satisfies Prisma.EngagementDepenseSelect;

const LIQUIDATION_SELECT = {
  id: true,
  numero: true,
  engagementId: true,
  montant: true,
  observations: true,
  createurId: true,
  createdAt: true,
  engagement: { select: ENGAGEMENT_RESUME_SELECT },
  mandat: { select: MANDAT_SELECT },
} satisfies Prisma.LiquidationDepenseSelect;

type LigneLiquidation = Prisma.LiquidationDepenseGetPayload<{ select: typeof LIQUIDATION_SELECT }>;
type LigneMandat = Prisma.MandatPaiementGetPayload<{ select: typeof MANDAT_SELECT }>;

/** Transition d'un mandat : statuts de départ admis, statut d'arrivée, action historisée. */
interface Transition {
  depuis: readonly StatutMandat[];
  vers: StatutMandat;
  action: ActionMandat;
  data?: Prisma.MandatPaiementUncheckedUpdateManyInput;
  motif?: string;
  details?: Prisma.InputJsonObject;
}

/** Machine chargée ou réseau lent : délais explicites plutôt que les 2 s par défaut de Prisma. */
const OPTIONS_TX = { timeout: 15_000, maxWait: 5_000 };
const MESSAGE_INTROUVABLE = 'Liquidation introuvable';
const MESSAGE_VERSION = 'Le mandat a été modifié entre-temps : relire puis recommencer';

/**
 * Liquidation et mandats (chantier F-04), suite de la chaîne de dépense
 * (REGLES § 6.3) :
 *
 * - **bon de liquidation** établi depuis un engagement pris en charge par
 *   l'agence comptable (F-02), numéroté (B-06a, registre LIQUIDATIONS) ;
 *   liquidations partielles dont le cumul (mandats non annulés) ne dépasse
 *   jamais le montant engagé, contrôlé sous verrou de la ligne de
 *   l'engagement ;
 * - **PDF du bon** (F-04c) demandé dans la même transaction, avec le numéro
 *   de la liquidation : ses montants sont ceux du moment où elle est établie ;
 * - **mandat** créé avec la liquidation (`EN_PREPARATION`), suivi par
 *   l'agence comptable : `PRET_A_PAYER`, `PAYE`, ou `ANNULE` avec motif ;
 * - **séparation des tâches** : l'auteur de la liquidation ne passe pas son
 *   mandat à `PAYE` ;
 * - **paiement strictement unique** : transition conditionnée à la version et
 *   au statut lus, une requête rejouée échoue en 409 ; aucun réessai
 *   automatique ;
 * - historique, audit dans la transaction, notifications (catégorie FINANCE).
 */
@Injectable()
export class LiquidationsService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly numerotation: NumerotationService,
    private readonly notifications: NotificationsService,
    private readonly documents: DocumentsService,
    @Inject(CONFIG_LIQUIDATIONS) private readonly config: ConfigLiquidations,
  ) {}

  /** Bon (métadonnées et PDF) : mêmes lecteurs que les liquidations. */
  onModuleInit(): void {
    this.documents.enregistrerRegleLecture(
      MODELE_LIQUIDATION,
      (utilisateur, document) =>
        document.entity === ENTITE_LIQUIDATION && this.aUnRole(utilisateur, this.rolesLecture()),
    );
  }

  rolesCreation(): readonly string[] {
    return this.config.rolesCreation;
  }

  rolesMandat(): readonly string[] {
    return this.config.rolesMandat;
  }

  rolesLecture(): readonly string[] {
    const c = this.config;
    return [...new Set([...c.rolesLecture, ...c.rolesCreation, ...c.rolesMandat])];
  }

  // ── Bon de liquidation ───────────────────────────────────────────────────

  async creer(dto: CreerLiquidationDto, user: Appelant): Promise<LiquidationResponseDto> {
    const montant = new Prisma.Decimal(dto.montant);
    if (montant.lte(0)) throw new BadRequestException('Le montant doit être strictement positif');
    if (dto.cleIdempotence) {
      const existant = await this.rejouer(dto.cleIdempotence, user);
      if (existant) return existant;
    }
    try {
      const cree = await this.prisma.$transaction(async (tx) => {
        // Verrou de l'engagement : deux liquidations simultanées ne dépassent pas ensemble le montant engagé.
        await tx.$queryRaw`SELECT "id" FROM "EngagementDepense" WHERE "id" = ${dto.engagementId} FOR UPDATE`;
        const engagement = await tx.engagementDepense.findUnique({
          where: { id: dto.engagementId },
          select: {
            id: true,
            statut: true,
            montant: true,
            numero: true,
            objet: true,
            beneficiaire: true,
            imputationBudgetaire: true,
            typeDepense: { select: { libelle: true } },
          },
        });
        if (!engagement) throw new UnprocessableEntityException('Engagement inconnu');
        if (engagement.statut !== STATUT_ENGAGEMENT_LIQUIDABLE) {
          throw new ConflictException(
            `Un engagement au statut ${engagement.statut} ne peut pas être liquidé ` +
              '(pris en charge par l’agence comptable seulement)',
          );
        }
        const dejaLiquide = await this.montantLiquide(tx, engagement.id);
        const reste = engagement.montant.minus(dejaLiquide);
        if (montant.gt(reste)) {
          throw new UnprocessableEntityException(
            `Montant supérieur au reste à liquider de l’engagement (${reste.toFixed(2)} GNF)`,
          );
        }
        const registre = await tx.registreNumerotation.findUnique({
          where: { code: REGISTRE_LIQUIDATIONS },
          select: { actif: true },
        });
        if (!registre?.actif) {
          throw new ConflictException(
            `Le registre de numérotation ${REGISTRE_LIQUIDATIONS} n'existe pas ou est inactif : ` +
              "l'administrateur doit le créer ou le réactiver (Administration, Registres) avant toute liquidation.",
          );
        }
        const maintenant = new Date();
        const numero = await this.numerotation.attribuer(tx, REGISTRE_LIQUIDATIONS, maintenant);
        const liquidation = await tx.liquidationDepense.create({
          data: {
            numero: numero.numero,
            registreNumerotationId: numero.registreId,
            annee: numero.annee,
            sequence: numero.sequence,
            engagementId: engagement.id,
            montant,
            observations: dto.observations ?? null,
            createurId: user.id,
            cleIdempotence: dto.cleIdempotence ?? null,
            mandat: { create: {} },
          },
          select: LIQUIDATION_SELECT,
        });
        const mandat = this.mandatDe(liquidation);
        await this.historiser(tx, mandat.id, ActionMandat.CREATION, null, StatutMandat.EN_PREPARATION, user);
        await this.audit.record(tx, {
          action: 'CREATE',
          entity: 'LiquidationDepense',
          entityId: liquidation.id,
          actorId: user.id,
          details: {
            numero: liquidation.numero,
            engagementId: engagement.id,
            montant: liquidation.montant.toString(),
            mandatId: mandat.id,
          },
        });
        const auteur = await tx.utilisateur.findUniqueOrThrow({
          where: { id: user.id },
          select: { nom: true, prenom: true },
        });
        await this.documents.demander(tx, {
          registre: REGISTRE_LIQUIDATIONS,
          modele: MODELE_LIQUIDATION,
          entity: ENTITE_LIQUIDATION,
          entityId: liquidation.id,
          donnees: {
            ...construireDonneesBon({
              // Attribué dès la soumission du dossier : jamais nul une fois pris en charge.
              engagement: { ...engagement, numero: engagement.numero ?? '' },
              montant,
              dejaLiquide,
              observations: liquidation.observations,
              auteur,
            }),
          },
          demandeurId: user.id,
          date: maintenant,
          numeroAttribue: numero,
        });
        await this.notifier(
          tx,
          liquidation,
          await this.comptesDesRoles(tx, this.config.rolesMandat),
          user.id,
          'Mandat à préparer : liquidation',
        );
        return liquidation;
      }, OPTIONS_TX);
      return this.versDto(cree);
    } catch (erreur) {
      // Deux créations simultanées avec la même clé : la seconde rejoue la première.
      if (dto.cleIdempotence && this.estDoublon(erreur)) {
        const existant = await this.rejouer(dto.cleIdempotence, user);
        if (existant) return existant;
      }
      throw erreur;
    }
  }

  // ── Mandat (agence comptable) ────────────────────────────────────────────

  marquerPretAPayer(id: string, dto: VersionMandatDto, user: Appelant): Promise<LiquidationResponseDto> {
    return this.transition(id, dto.version, user, {
      depuis: [StatutMandat.EN_PREPARATION],
      vers: StatutMandat.PRET_A_PAYER,
      action: ActionMandat.PRET_A_PAYER,
    });
  }

  /**
   * Paiement : opération strictement unique. Conditionnée à la version et au
   * statut lus ; une requête rejouée (réseau coupé, double clic) échoue en
   * 409 sans rien écrire. Aucun réessai automatique, ni ici ni ailleurs.
   */
  payer(id: string, dto: PayerMandatDto, user: Appelant): Promise<LiquidationResponseDto> {
    const reference = dto.referencePaiement ?? null;
    return this.transition(id, dto.version, user, {
      depuis: [StatutMandat.PRET_A_PAYER],
      vers: StatutMandat.PAYE,
      action: ActionMandat.PAIEMENT,
      data: { referencePaiement: reference, datePaiement: new Date() },
      details: { referencePaiement: reference },
    });
  }

  annuler(id: string, dto: AnnulerMandatDto, user: Appelant): Promise<LiquidationResponseDto> {
    return this.transition(id, dto.version, user, {
      depuis: STATUTS_EN_COURS,
      vers: StatutMandat.ANNULE,
      action: ActionMandat.ANNULATION,
      data: { motifAnnulation: dto.motif },
      motif: dto.motif,
    });
  }

  // ── Lecture ──────────────────────────────────────────────────────────────

  async lister(query: ListLiquidationsQueryDto, user: Appelant): Promise<PaginatedLiquidationsResponseDto> {
    const filtres: Prisma.LiquidationDepenseWhereInput[] = [];
    if (query.engagementId) filtres.push({ engagementId: query.engagementId });
    if (query.statutMandat) filtres.push({ mandat: { is: { statut: query.statutMandat } } });
    if (query.aTraiter) {
      const statuts = this.aUnRole(user, this.config.rolesMandat) ? [...STATUTS_EN_COURS] : [];
      filtres.push({ mandat: { is: { statut: { in: statuts } } } });
    }
    if (query.q) {
      const contient = { contains: query.q, mode: 'insensitive' as const };
      filtres.push({
        OR: [
          { numero: contient },
          { engagement: { is: { numero: contient } } },
          { engagement: { is: { beneficiaire: contient } } },
        ],
      });
    }
    const where: Prisma.LiquidationDepenseWhereInput = filtres.length > 0 ? { AND: filtres } : {};
    const { page, limit } = query;
    const [lignes, total] = await Promise.all([
      this.prisma.liquidationDepense.findMany({
        where,
        select: LIQUIDATION_SELECT,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.liquidationDepense.count({ where }),
    ]);
    return {
      data: lignes.map((l) => this.versDto(l)),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  async detail(id: string): Promise<LiquidationDetailDto> {
    const liquidation = await this.prisma.liquidationDepense.findUnique({
      where: { id },
      select: {
        ...LIQUIDATION_SELECT,
        engagement: { select: { ...ENGAGEMENT_RESUME_SELECT, montant: true } },
      },
    });
    if (!liquidation) throw new NotFoundException(MESSAGE_INTROUVABLE);
    const mandat = this.mandatDe(liquidation);
    const [historique, liquide, bon] = await Promise.all([
      this.prisma.historiqueMandat.findMany({
        where: { mandatId: mandat.id },
        select: {
          id: true,
          action: true,
          statutAvant: true,
          statutApres: true,
          motif: true,
          details: true,
          acteurId: true,
          acteur: { select: ACTEUR_SELECT },
          createdAt: true,
        },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      }),
      this.montantLiquide(this.prisma, liquidation.engagementId),
      this.prisma.documentGenere.findFirst({
        where: { entity: ENTITE_LIQUIDATION, entityId: id, modele: MODELE_LIQUIDATION },
        select: { id: true, statut: true, fichierId: true, genereLe: true, revoqueLe: true },
      }),
    ]);
    const { montant: montantEngage, ...engagement } = liquidation.engagement;
    return {
      ...this.versDto({ ...liquidation, engagement }),
      situation: {
        montantEngage: montantEngage.toFixed(2),
        montantLiquide: liquide.toFixed(2),
        resteALiquider: montantEngage.minus(liquide).toFixed(2),
      },
      historique,
      bon,
    };
  }

  // ── Outils ───────────────────────────────────────────────────────────────

  private async transition(
    id: string,
    version: number,
    user: Appelant,
    t: Transition,
  ): Promise<LiquidationResponseDto> {
    const apres = await this.prisma.$transaction(async (tx) => {
      const liquidation = await tx.liquidationDepense.findUnique({
        where: { id },
        select: LIQUIDATION_SELECT,
      });
      if (!liquidation) throw new NotFoundException(MESSAGE_INTROUVABLE);
      const mandat = this.mandatDe(liquidation);
      if (!t.depuis.includes(mandat.statut)) {
        throw new ConflictException(
          `Un mandat au statut ${mandat.statut} ne peut pas passer à ${t.vers} ` +
            `(attendu : ${t.depuis.join(' ou ')})`,
        );
      }
      if (mandat.version !== version) throw new ConflictException(MESSAGE_VERSION);
      if (t.vers === StatutMandat.PAYE && liquidation.createurId === user.id) {
        throw new ForbiddenException(
          'Vous avez établi cette liquidation : vous ne pouvez pas en enregistrer le paiement',
        );
      }
      const { count } = await tx.mandatPaiement.updateMany({
        where: { id: mandat.id, version, statut: mandat.statut },
        data: { ...t.data, statut: t.vers, version: { increment: 1 } },
      });
      if (count !== 1) throw new ConflictException(MESSAGE_VERSION);
      await this.historiser(tx, mandat.id, t.action, mandat.statut, t.vers, user, t.motif, t.details);
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'MandatPaiement',
        entityId: mandat.id,
        actorId: user.id,
        details: {
          operation: t.action.toLowerCase(),
          liquidationId: liquidation.id,
          statutAvant: mandat.statut,
          statut: t.vers,
          ...(t.details ?? {}),
        },
      });
      if (t.vers === StatutMandat.ANNULE) {
        await this.revoquerBon(tx, liquidation.id, t.motif ?? '', user);
      }
      if (t.vers === StatutMandat.PAYE || t.vers === StatutMandat.ANNULE) {
        // La DAF (rôles de liquidation) et l'auteur de la liquidation sont informés.
        const destinataires = await this.comptesDesRoles(tx, this.config.rolesCreation);
        await this.notifier(
          tx,
          liquidation,
          [...destinataires, liquidation.createurId],
          user.id,
          t.vers === StatutMandat.PAYE ? 'Mandat payé : liquidation' : 'Mandat annulé : liquidation',
          t.vers === StatutMandat.ANNULE ? `Annulé : ${t.motif}` : undefined,
        );
      }
      return tx.liquidationDepense.findUniqueOrThrow({ where: { id }, select: LIQUIDATION_SELECT });
    }, OPTIONS_TX);
    return this.versDto(apres);
  }

  /**
   * Le bon d'un mandat annulé ne fait plus foi : révoqué dans la transaction
   * de l'annulation. Une liquidation antérieure à F-04c n'a pas de bon.
   */
  private async revoquerBon(tx: Tx, liquidationId: string, motif: string, user: Appelant): Promise<void> {
    const bon = await tx.documentGenere.findFirst({
      where: { entity: ENTITE_LIQUIDATION, entityId: liquidationId, modele: MODELE_LIQUIDATION },
      select: { id: true },
    });
    if (!bon) return;
    await this.documents.revoquer(tx, {
      documentId: bon.id,
      motif: `Mandat annulé : ${motif}`,
      acteurId: user.id,
    });
  }

  /** Cumul liquidé d'un engagement : liquidations dont le mandat n'est pas annulé. */
  private async montantLiquide(client: Tx, engagementId: string): Promise<Prisma.Decimal> {
    const { _sum } = await client.liquidationDepense.aggregate({
      where: { engagementId, mandat: { is: { statut: { not: StatutMandat.ANNULE } } } },
      _sum: { montant: true },
    });
    return _sum.montant ?? new Prisma.Decimal(0);
  }

  /** Le mandat est créé dans la même transaction que la liquidation : son absence est une incohérence. */
  private mandatDe(l: { mandat: LigneMandat | null }): LigneMandat {
    if (!l.mandat) throw new ConflictException('Liquidation sans mandat');
    return l.mandat;
  }

  private aUnRole(user: Pick<AuthenticatedUser, 'roles'>, roles: readonly string[]): boolean {
    return user.roles.some((role) => roles.includes(role));
  }

  private async rejouer(cle: string, user: Appelant): Promise<LiquidationResponseDto | null> {
    const existant = await this.prisma.liquidationDepense.findUnique({
      where: { cleIdempotence: cle },
      select: LIQUIDATION_SELECT,
    });
    if (!existant) return null;
    if (existant.createurId !== user.id) {
      throw new ConflictException('Clé d’idempotence déjà utilisée pour une autre liquidation');
    }
    return this.versDto(existant);
  }

  private estDoublon(erreur: unknown): boolean {
    return erreur instanceof Prisma.PrismaClientKnownRequestError && erreur.code === 'P2002';
  }

  private async historiser(
    tx: Tx,
    mandatId: string,
    action: ActionMandat,
    statutAvant: StatutMandat | null,
    statutApres: StatutMandat,
    user: Appelant,
    motif: string | null = null,
    details?: Prisma.InputJsonObject,
  ): Promise<void> {
    await tx.historiqueMandat.create({
      data: { mandatId, action, statutAvant, statutApres, motif, details, acteurId: user.id },
    });
  }

  private async comptesDesRoles(tx: Tx, roles: readonly string[]): Promise<string[]> {
    const comptes = await tx.utilisateur.findMany({
      where: { estActif: true, roles: { some: { role: { nomRole: { in: [...roles] } } } } },
      select: { id: true },
    });
    return comptes.map((c) => c.id);
  }

  private async notifier(
    tx: Tx,
    liquidation: LigneLiquidation,
    destinataires: string[],
    acteurId: string,
    titre: string,
    message?: string,
  ): Promise<void> {
    const ids = [...new Set(destinataires)].filter((idCompte) => idCompte !== acteurId);
    if (ids.length === 0) return;
    const engagement = liquidation.engagement;
    const resume = `${engagement.numero ?? ''} ${engagement.beneficiaire} — ${liquidation.montant.toFixed(2)} GNF`;
    await this.notifications.notifier(
      tx,
      {
        destinataireIds: ids,
        categorie: CategorieNotification.FINANCE,
        titre: `${titre} ${liquidation.numero}`.slice(0, 200),
        message: (message ?? resume).trim().slice(0, 2000),
        lien: `/liquidations-depense/${liquidation.id}`,
        entity: 'LiquidationDepense',
        entityId: liquidation.id,
      },
      acteurId,
    );
  }

  private versDto(l: LigneLiquidation): LiquidationResponseDto {
    return { ...l, montant: l.montant.toFixed(2), mandat: this.mandatDe(l) };
  }
}
