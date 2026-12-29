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
import { ActionEngagement, CategorieNotification, Prisma, StatutEngagement } from '@prisma/client';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { AuditService } from '../../common/audit/audit.service';
import { PrismaService } from '../../database/prisma/prisma.service';
import { NumerotationService } from '../../documents/numerotation.service';
import { NotificationsService } from '../../notifications/notifications.service';
import { StorageService } from '../../storage/storage.service';
import { ACTEUR_SELECT } from '../common/acteur.dto';
import { CONFIG_ENGAGEMENTS, type ConfigEngagements } from './engagements.config';
import {
  AjouterPieceEngagementDto,
  AnnulerEngagementDto,
  CompletudeEngagementDto,
  CreerEngagementDto,
  DeciderEngagementDto,
  EngagementDetailDto,
  EngagementResponseDto,
  ListEngagementsQueryDto,
  ModifierEngagementDto,
  PaginatedEngagementsResponseDto,
  PieceEngagementDto,
  RattacherPieceEngagementDto,
  VersionEngagementDto,
} from './dto/engagements.dto';

type Appelant = Pick<AuthenticatedUser, 'id' | 'roles'>;
type Tx = Prisma.TransactionClient;

/**
 * Registre de numérotation (B-06a) des engagements, créé par l'administrateur
 * (`POST /registres-numerotation`, préfixe au choix, ex. ENG) : aucun n'est
 * créé par le seed.
 */
export const REGISTRE_ENGAGEMENTS = 'ENGAGEMENTS_DEPENSE';

/** Statuts où la DAF reprend la main (modification, pièces, transmission, annulation). */
const STATUTS_CONSTITUTION: readonly StatutEngagement[] = [
  StatutEngagement.BROUILLON,
  StatutEngagement.REJETE,
];

/** Étapes de décision, dans l'ordre de la chaîne. */
interface EtapeDecision {
  rolesCle: 'rolesControle' | 'rolesSignature' | 'rolesPriseEnCharge';
  action: ActionEngagement;
  suivant: StatutEngagement;
  libelle: string;
}

const ETAPES: Partial<Record<StatutEngagement, EtapeDecision>> = {
  SOUMIS_CONTROLE: {
    rolesCle: 'rolesControle',
    action: ActionEngagement.VISA,
    suivant: StatutEngagement.VISE,
    libelle: 'contrôle financier',
  },
  VISE: {
    rolesCle: 'rolesSignature',
    action: ActionEngagement.SIGNATURE,
    suivant: StatutEngagement.SIGNE,
    libelle: 'signature de la Direction',
  },
  SIGNE: {
    rolesCle: 'rolesPriseEnCharge',
    action: ActionEngagement.PRISE_EN_CHARGE,
    suivant: StatutEngagement.PRIS_EN_CHARGE,
    libelle: 'prise en charge par l’agence comptable',
  },
};

/** Étape (statut de départ) d'une décision de l'historique. */
const STATUT_DE_DECISION: Partial<Record<ActionEngagement, StatutEngagement>> = {
  VISA: StatutEngagement.SOUMIS_CONTROLE,
  SIGNATURE: StatutEngagement.VISE,
  PRISE_EN_CHARGE: StatutEngagement.SIGNE,
};

const ACTIONS_CONSTITUTION: readonly ActionEngagement[] = [
  ActionEngagement.CREATION,
  ActionEngagement.MODIFICATION,
  ActionEngagement.TRANSMISSION,
  ActionEngagement.ANNULATION,
];

const ENGAGEMENT_SELECT = {
  id: true,
  numero: true,
  objet: true,
  beneficiaire: true,
  montant: true,
  imputationBudgetaire: true,
  observations: true,
  typeDepenseId: true,
  statut: true,
  motifRejet: true,
  createurId: true,
  version: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.EngagementDepenseSelect;

type LigneEngagement = Prisma.EngagementDepenseGetPayload<{ select: typeof ENGAGEMENT_SELECT }>;

const CHAMPS_MODIFIABLES = [
  'objet',
  'beneficiaire',
  'montant',
  'imputationBudgetaire',
  'observations',
  'typeDepenseId',
] as const;

const PIECE_SELECT = {
  pieceExigeeId: true,
  ajouteParId: true,
  createdAt: true,
  fichier: { select: { id: true, nomOriginal: true, typeMime: true, taille: true, sha256: true } },
} satisfies Prisma.PieceDepenseSelect;

type LignePiece = Prisma.PieceDepenseGetPayload<{ select: typeof PIECE_SELECT }>;

/** Machine chargée ou réseau lent : délais explicites plutôt que les 2 s par défaut de Prisma. */
const OPTIONS_TX = { timeout: 15_000, maxWait: 5_000 };
const MESSAGE_INTROUVABLE = 'Engagement introuvable';
const MESSAGE_VERSION = 'Le dossier a été modifié entre-temps : relire puis recommencer';

/**
 * Engagement de dépense (chantier F-02) : chaîne DAF → contrôle financier →
 * Direction → agence comptable (REGLES § 6.3).
 *
 * - **séparation des rôles** : qui a constitué le dossier (création,
 *   modification, pièces, transmission) ne décide à aucune étape, et une
 *   même personne ne décide pas à deux étapes différentes d'un dossier ;
 * - **verrou optimiste** sur toute mutation (`version`), transitions
 *   conditionnées au statut attendu : une requête rejouée échoue en 409 au
 *   lieu d'agir deux fois ; aucun réessai automatique ;
 * - **numéro contrôlé** attribué à la première transmission (B-06a) ;
 * - **historique** de chaque action, audit, notifications aux acteurs de
 *   l'étape suivante (catégorie FINANCE).
 */
@Injectable()
export class EngagementsService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly numerotation: NumerotationService,
    private readonly storage: StorageService,
    private readonly notifications: NotificationsService,
    @Inject(CONFIG_ENGAGEMENTS) private readonly config: ConfigEngagements,
  ) {}

  onModuleInit(): void {
    this.storage.enregistrerRegleAcces('EngagementDepense', async (utilisateur, fichier) => {
      if (!fichier.entityId || !this.aUnRole(utilisateur, this.rolesLecture())) return false;
      // Le rattachement se vérifie ici : entity/entityId ne prouvent rien seuls.
      const piece = await this.prisma.pieceDepense.findUnique({
        where: { fichierId: fichier.id },
        select: { engagementId: true },
      });
      return piece?.engagementId === fichier.entityId;
    });
  }

  rolesConstitution(): readonly string[] {
    return this.config.rolesConstitution;
  }

  rolesDecision(): readonly string[] {
    const c = this.config;
    return [...new Set([...c.rolesControle, ...c.rolesSignature, ...c.rolesPriseEnCharge])];
  }

  /** Tous les acteurs de la chaîne voient le statut des dossiers (REGLES § 6.3). */
  rolesLecture(): readonly string[] {
    return [...new Set([...this.config.rolesConstitution, ...this.rolesDecision()])];
  }

  // ── Constitution (DAF) ───────────────────────────────────────────────────

  async creer(dto: CreerEngagementDto, user: Appelant): Promise<EngagementResponseDto> {
    this.verifierMontant(dto.montant);
    if (dto.cleIdempotence) {
      const existant = await this.rejouer(dto.cleIdempotence, user);
      if (existant) return existant;
    }
    try {
      const cree = await this.prisma.$transaction(async (tx) => {
        if (dto.typeDepenseId) await this.verifierTypeActif(tx, dto.typeDepenseId);
        const engagement = await tx.engagementDepense.create({
          data: {
            objet: dto.objet,
            beneficiaire: dto.beneficiaire,
            montant: new Prisma.Decimal(dto.montant),
            imputationBudgetaire: dto.imputationBudgetaire ?? null,
            observations: dto.observations ?? null,
            typeDepenseId: dto.typeDepenseId ?? null,
            createurId: user.id,
            cleIdempotence: dto.cleIdempotence ?? null,
          },
          select: ENGAGEMENT_SELECT,
        });
        await this.historiser(
          tx,
          engagement.id,
          ActionEngagement.CREATION,
          null,
          StatutEngagement.BROUILLON,
          user,
        );
        await this.audit.record(tx, {
          action: 'CREATE',
          entity: 'EngagementDepense',
          entityId: engagement.id,
          actorId: user.id,
          details: {
            montant: engagement.montant.toString(),
            statut: engagement.statut,
            typeDepenseId: engagement.typeDepenseId,
          },
        });
        return engagement;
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

  async modifier(id: string, dto: ModifierEngagementDto, user: Appelant): Promise<EngagementDetailDto> {
    if (dto.montant !== undefined) this.verifierMontant(dto.montant);
    await this.prisma.$transaction(async (tx) => {
      const actuel = await this.charger(tx, id, dto.version, STATUTS_CONSTITUTION, 'modifié');
      const avant: Record<string, string | null> = {};
      const apres: Record<string, string | null> = {};
      const data: Prisma.EngagementDepenseUpdateManyMutationInput = {};
      for (const champ of CHAMPS_MODIFIABLES) {
        const demande = dto[champ];
        if (demande === undefined) continue;
        const ancien = champ === 'montant' ? actuel.montant.toString() : actuel[champ];
        const egal =
          champ === 'montant'
            ? demande !== null && actuel.montant.equals(new Prisma.Decimal(demande))
            : demande === ancien;
        if (egal) continue;
        avant[champ] = ancien;
        apres[champ] = champ === 'montant' ? new Prisma.Decimal(demande as string).toString() : demande;
        if (champ === 'montant') data.montant = new Prisma.Decimal(demande as string);
        else (data as Record<string, unknown>)[champ] = demande;
      }
      const champs = Object.keys(apres);
      if (champs.length === 0) {
        throw new BadRequestException('Aucune modification par rapport au dossier actuel');
      }
      if (typeof apres.typeDepenseId === 'string') await this.verifierTypeActif(tx, apres.typeDepenseId);
      await this.transition(tx, id, dto.version, actuel.statut, data);
      await this.historiser(tx, id, ActionEngagement.MODIFICATION, actuel.statut, actuel.statut, user, null, {
        avant,
        apres,
      });
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'EngagementDepense',
        entityId: id,
        actorId: user.id,
        details: { operation: 'modification', champs },
      });
    }, OPTIONS_TX);
    return this.detail(id);
  }

  /**
   * Joint une pièce déposée par `POST /fichiers` (B-04) pour ce dossier
   * (`entity=EngagementDepense`, `entityId`), par le compte qui la joint.
   * Aucun retrait : une pièce erronée reste visible dans le dossier.
   */
  async ajouterPiece(
    id: string,
    dto: AjouterPieceEngagementDto,
    user: Appelant,
  ): Promise<PieceEngagementDto> {
    const piece = await this.prisma.$transaction(async (tx) => {
      const engagement = await tx.engagementDepense.findUnique({
        where: { id },
        select: { statut: true, typeDepenseId: true },
      });
      if (!engagement) throw new NotFoundException(MESSAGE_INTROUVABLE);
      if (!STATUTS_CONSTITUTION.includes(engagement.statut)) {
        throw new ConflictException(
          'Pièce refusée : le dossier n’est ni en brouillon ni rejeté (il est entre les mains de la chaîne)',
        );
      }
      const fichier = await tx.fichierStocke.findUnique({
        where: { id: dto.fichierId },
        select: { deposeParId: true, entity: true, entityId: true, justificatif: { select: { id: true } } },
      });
      if (!fichier || fichier.deposeParId !== user.id) {
        throw new NotFoundException('Fichier introuvable parmi vos dépôts');
      }
      if (fichier.entity !== 'EngagementDepense' || fichier.entityId !== id) {
        throw new UnprocessableEntityException(
          'Le fichier doit être déposé pour ce dossier (entity=EngagementDepense, entityId=identifiant du dossier)',
        );
      }
      if (fichier.justificatif) throw new ConflictException('Fichier déjà joint à ce dossier');
      if (dto.pieceExigeeId) await this.verifierPieceExigee(tx, dto.pieceExigeeId, engagement.typeDepenseId);
      const cree = await tx.pieceDepense.create({
        data: {
          engagementId: id,
          fichierId: dto.fichierId,
          pieceExigeeId: dto.pieceExigeeId ?? null,
          ajouteParId: user.id,
        },
        select: PIECE_SELECT,
      });
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'EngagementDepense',
        entityId: id,
        actorId: user.id,
        details: { operation: 'piece', fichierId: dto.fichierId, pieceExigeeId: cree.pieceExigeeId },
      });
      return cree;
    }, OPTIONS_TX);
    return this.versPiece(piece);
  }

  /** Transmission au contrôle financier (première fois ou après rejet). */
  async transmettre(id: string, dto: VersionEngagementDto, user: Appelant): Promise<EngagementResponseDto> {
    const transmis = await this.prisma.$transaction(async (tx) => {
      const actuel = await this.charger(tx, id, dto.version, STATUTS_CONSTITUTION, 'transmis');
      if (
        this.config.pieceObligatoire &&
        (await tx.pieceDepense.count({ where: { engagementId: id } })) === 0
      ) {
        throw new UnprocessableEntityException(
          'Joindre au moins une pièce justificative avant la transmission',
        );
      }
      if (this.config.typeObligatoire && actuel.typeDepenseId === null) {
        throw new UnprocessableEntityException('Choisir un type de dépense avant la transmission');
      }
      const completude = await this.completude(tx, id, actuel.typeDepenseId);
      const manquantes = completude.piecesExigees.filter((p) => p.obligatoire && !p.fournie);
      if (manquantes.length > 0) {
        throw new UnprocessableEntityException(
          `Pièces obligatoires manquantes pour le type « ${completude.typeDepense?.libelle} » : ` +
            manquantes.map((p) => p.libelle).join(', '),
        );
      }
      const data: Prisma.EngagementDepenseUncheckedUpdateManyInput = {
        statut: StatutEngagement.SOUMIS_CONTROLE,
        motifRejet: null,
      };
      if (actuel.numero === null) {
        const registre = await tx.registreNumerotation.findUnique({
          where: { code: REGISTRE_ENGAGEMENTS },
          select: { actif: true },
        });
        if (!registre?.actif) {
          throw new ConflictException(
            `Le registre de numérotation ${REGISTRE_ENGAGEMENTS} n'existe pas ou est inactif : ` +
              "l'administrateur doit le créer ou le réactiver (Administration, Registres) avant toute transmission.",
          );
        }
        const numero = await this.numerotation.attribuer(tx, REGISTRE_ENGAGEMENTS, new Date());
        Object.assign(data, {
          numero: numero.numero,
          registreNumerotationId: numero.registreId,
          annee: numero.annee,
          sequence: numero.sequence,
        });
      }
      await this.transition(tx, id, dto.version, actuel.statut, data);
      await this.historiser(
        tx,
        id,
        ActionEngagement.TRANSMISSION,
        actuel.statut,
        StatutEngagement.SOUMIS_CONTROLE,
        user,
      );
      const apres = await tx.engagementDepense.findUniqueOrThrow({
        where: { id },
        select: ENGAGEMENT_SELECT,
      });
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'EngagementDepense',
        entityId: id,
        actorId: user.id,
        details: { operation: 'transmission', numero: apres.numero, statut: apres.statut },
      });
      await this.notifierRoles(tx, apres, this.config.rolesControle, user.id, 'À viser : engagement');
      return apres;
    }, OPTIONS_TX);
    return this.versDto(transmis);
  }

  async annuler(id: string, dto: AnnulerEngagementDto, user: Appelant): Promise<EngagementResponseDto> {
    const annule = await this.prisma.$transaction(async (tx) => {
      const actuel = await this.charger(tx, id, dto.version, STATUTS_CONSTITUTION, 'annulé');
      await this.transition(tx, id, dto.version, actuel.statut, {
        statut: StatutEngagement.ANNULE,
        motifRejet: null,
      });
      await this.historiser(
        tx,
        id,
        ActionEngagement.ANNULATION,
        actuel.statut,
        StatutEngagement.ANNULE,
        user,
        dto.motif,
      );
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'EngagementDepense',
        entityId: id,
        actorId: user.id,
        details: { operation: 'annulation', statut: StatutEngagement.ANNULE },
      });
      return tx.engagementDepense.findUniqueOrThrow({ where: { id }, select: ENGAGEMENT_SELECT });
    }, OPTIONS_TX);
    return this.versDto(annule);
  }

  // ── Décisions (contrôle financier, Direction, agence comptable) ──────────

  async decider(id: string, dto: DeciderEngagementDto, user: Appelant): Promise<EngagementResponseDto> {
    const decide = await this.prisma.$transaction(async (tx) => {
      const actuel = await tx.engagementDepense.findUnique({ where: { id }, select: ENGAGEMENT_SELECT });
      if (!actuel) throw new NotFoundException(MESSAGE_INTROUVABLE);
      const etape = ETAPES[actuel.statut];
      if (!etape) {
        throw new ConflictException(`Aucune décision attendue sur un dossier au statut ${actuel.statut}`);
      }
      const roles = this.config[etape.rolesCle];
      if (!this.aUnRole(user, roles)) {
        throw new ForbiddenException(
          `Décision réservée à l’étape « ${etape.libelle} » : ${roles.join(', ')}`,
        );
      }
      if (actuel.version !== dto.version) throw new ConflictException(MESSAGE_VERSION);
      await this.verifierSeparation(tx, actuel, user);

      const rejet = dto.decision === 'REJETE';
      const suivant = rejet ? StatutEngagement.REJETE : etape.suivant;
      await this.transition(tx, id, dto.version, actuel.statut, {
        statut: suivant,
        ...(rejet ? { motifRejet: dto.motif } : {}),
      });
      await this.historiser(
        tx,
        id,
        rejet ? ActionEngagement.REJET : etape.action,
        actuel.statut,
        suivant,
        user,
        dto.motif ?? null,
      );
      const apres = await tx.engagementDepense.findUniqueOrThrow({
        where: { id },
        select: ENGAGEMENT_SELECT,
      });
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'EngagementDepense',
        entityId: id,
        actorId: user.id,
        details: {
          operation: rejet ? 'rejet' : etape.action.toLowerCase(),
          statutAvant: actuel.statut,
          statut: suivant,
        },
      });

      if (rejet || suivant === StatutEngagement.PRIS_EN_CHARGE) {
        const constitution = await this.acteursConstitution(tx, apres);
        await this.notifier(
          tx,
          apres,
          [...constitution],
          user.id,
          rejet ? 'Engagement rejeté' : 'Engagement pris en charge',
          rejet ? `Rejeté à l’étape « ${etape.libelle} » : ${dto.motif}` : undefined,
        );
      } else {
        const roles =
          suivant === StatutEngagement.VISE ? this.config.rolesSignature : this.config.rolesPriseEnCharge;
        await this.notifierRoles(
          tx,
          apres,
          roles,
          user.id,
          suivant === StatutEngagement.VISE ? 'À signer : engagement' : 'À prendre en charge : engagement',
        );
      }
      return apres;
    }, OPTIONS_TX);
    return this.versDto(decide);
  }

  // ── Lecture ──────────────────────────────────────────────────────────────

  async lister(query: ListEngagementsQueryDto, user: Appelant): Promise<PaginatedEngagementsResponseDto> {
    const filtres: Prisma.EngagementDepenseWhereInput[] = [];
    if (query.statut) filtres.push({ statut: query.statut });
    if (query.aTraiter) filtres.push({ statut: { in: this.statutsATraiter(user) } });
    if (query.q) {
      filtres.push({
        OR: (['numero', 'objet', 'beneficiaire'] as const).map((champ) => ({
          [champ]: { contains: query.q, mode: 'insensitive' as const },
        })),
      });
    }
    const where: Prisma.EngagementDepenseWhereInput = filtres.length > 0 ? { AND: filtres } : {};
    const { page, limit } = query;
    const [lignes, total] = await Promise.all([
      this.prisma.engagementDepense.findMany({
        where,
        select: ENGAGEMENT_SELECT,
        orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.engagementDepense.count({ where }),
    ]);
    return {
      data: lignes.map((l) => this.versDto(l)),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  async detail(id: string): Promise<EngagementDetailDto> {
    const engagement = await this.prisma.engagementDepense.findUnique({
      where: { id },
      select: {
        ...ENGAGEMENT_SELECT,
        pieces: {
          select: PIECE_SELECT,
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        },
        historique: {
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
        },
      },
    });
    if (!engagement) throw new NotFoundException(MESSAGE_INTROUVABLE);
    const { pieces, historique, ...ligne } = engagement;
    const completude = await this.completude(this.prisma, id, ligne.typeDepenseId);
    return {
      ...this.versDto(ligne),
      pieces: pieces.map((p) => this.versPiece(p)),
      historique,
      completude,
    };
  }

  // ── Pièces exigées par type de dépense (F-03) ─────────────────────────────

  /**
   * Rattache une pièce déjà jointe à une pièce exigée du type du dossier, ou
   * la déclare complémentaire (`null`). Dossier en brouillon ou rejeté
   * seulement ; historisé comme une modification (l'auteur compte parmi les
   * acteurs de la constitution, séparation des rôles).
   */
  async rattacherPiece(
    id: string,
    fichierId: string,
    dto: RattacherPieceEngagementDto,
    user: Appelant,
  ): Promise<EngagementDetailDto> {
    await this.prisma.$transaction(async (tx) => {
      const actuel = await this.charger(tx, id, dto.version, STATUTS_CONSTITUTION, 'modifié');
      const piece = await tx.pieceDepense.findUnique({
        where: { fichierId },
        select: { engagementId: true, pieceExigeeId: true },
      });
      if (!piece || piece.engagementId !== id) {
        throw new NotFoundException('Pièce introuvable dans ce dossier');
      }
      if (piece.pieceExigeeId === dto.pieceExigeeId) {
        throw new BadRequestException('La pièce est déjà rattachée ainsi');
      }
      if (dto.pieceExigeeId) await this.verifierPieceExigee(tx, dto.pieceExigeeId, actuel.typeDepenseId);
      await tx.pieceDepense.update({ where: { fichierId }, data: { pieceExigeeId: dto.pieceExigeeId } });
      await this.transition(tx, id, dto.version, actuel.statut, {});
      const details = { fichierId, avant: piece.pieceExigeeId, apres: dto.pieceExigeeId };
      await this.historiser(tx, id, ActionEngagement.MODIFICATION, actuel.statut, actuel.statut, user, null, {
        operation: 'rattachement-piece',
        ...details,
      });
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'EngagementDepense',
        entityId: id,
        actorId: user.id,
        details: { operation: 'rattachement-piece', ...details },
      });
    }, OPTIONS_TX);
    return this.detail(id);
  }

  /**
   * Liste de contrôle : pièces exigées actives du type de dépense et fichiers
   * joints qui les fournissent. Sans type, la liste est vide et complète.
   */
  private async completude(
    client: Tx,
    engagementId: string,
    typeDepenseId: string | null,
  ): Promise<CompletudeEngagementDto> {
    if (typeDepenseId === null) return { typeDepense: null, complet: true, piecesExigees: [] };
    const [type, pieces] = await Promise.all([
      client.typeDepense.findUniqueOrThrow({
        where: { id: typeDepenseId },
        select: {
          id: true,
          code: true,
          libelle: true,
          actif: true,
          piecesExigees: {
            where: { actif: true },
            select: { id: true, code: true, libelle: true, obligatoire: true },
            orderBy: [{ ordre: 'asc' }, { code: 'asc' }],
          },
        },
      }),
      client.pieceDepense.findMany({
        where: { engagementId, pieceExigeeId: { not: null } },
        select: { pieceExigeeId: true, fichierId: true },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      }),
    ]);
    const { piecesExigees, ...typeDepense } = type;
    const etats = piecesExigees.map((p) => {
      const fichierIds = pieces.filter((j) => j.pieceExigeeId === p.id).map((j) => j.fichierId);
      return { ...p, fichierIds, fournie: fichierIds.length > 0 };
    });
    return {
      typeDepense,
      complet: etats.every((p) => !p.obligatoire || p.fournie),
      piecesExigees: etats,
    };
  }

  private async verifierTypeActif(tx: Tx, typeDepenseId: string): Promise<void> {
    const type = await tx.typeDepense.findUnique({ where: { id: typeDepenseId }, select: { actif: true } });
    if (!type?.actif) {
      throw new UnprocessableEntityException('Type de dépense inconnu ou désactivé');
    }
  }

  /** La pièce exigée doit appartenir au type du dossier et être active. */
  private async verifierPieceExigee(
    tx: Tx,
    pieceExigeeId: string,
    typeDepenseId: string | null,
  ): Promise<void> {
    if (typeDepenseId === null) {
      throw new UnprocessableEntityException(
        'Choisir le type de dépense du dossier avant de rattacher une pièce à une pièce exigée',
      );
    }
    const piece = await tx.pieceExigeeDepense.findUnique({
      where: { id: pieceExigeeId },
      select: { typeDepenseId: true, actif: true },
    });
    if (!piece || piece.typeDepenseId !== typeDepenseId || !piece.actif) {
      throw new UnprocessableEntityException(
        'Pièce exigée inconnue, désactivée ou d’un autre type de dépense que celui du dossier',
      );
    }
  }

  // ── Outils ───────────────────────────────────────────────────────────────

  private statutsATraiter(user: Appelant): StatutEngagement[] {
    const statuts: StatutEngagement[] = [];
    if (this.aUnRole(user, this.config.rolesConstitution)) statuts.push(...STATUTS_CONSTITUTION);
    if (this.aUnRole(user, this.config.rolesControle)) statuts.push(StatutEngagement.SOUMIS_CONTROLE);
    if (this.aUnRole(user, this.config.rolesSignature)) statuts.push(StatutEngagement.VISE);
    if (this.aUnRole(user, this.config.rolesPriseEnCharge)) statuts.push(StatutEngagement.SIGNE);
    return statuts;
  }

  private aUnRole(user: Pick<AuthenticatedUser, 'roles'>, roles: readonly string[]): boolean {
    return user.roles.some((role) => roles.includes(role));
  }

  private verifierMontant(montant: string): void {
    if (new Prisma.Decimal(montant).lte(0)) {
      throw new BadRequestException('Le montant doit être strictement positif');
    }
  }

  private async rejouer(cle: string, user: Appelant): Promise<EngagementResponseDto | null> {
    const existant = await this.prisma.engagementDepense.findUnique({
      where: { cleIdempotence: cle },
      select: ENGAGEMENT_SELECT,
    });
    if (!existant) return null;
    if (existant.createurId !== user.id) {
      throw new ConflictException('Clé d’idempotence déjà utilisée pour un autre dossier');
    }
    return this.versDto(existant);
  }

  private estDoublon(erreur: unknown): boolean {
    return erreur instanceof Prisma.PrismaClientKnownRequestError && erreur.code === 'P2002';
  }

  private async charger(
    tx: Tx,
    id: string,
    version: number,
    statutsPermis: readonly StatutEngagement[],
    verbe: string,
  ): Promise<LigneEngagement> {
    const engagement = await tx.engagementDepense.findUnique({ where: { id }, select: ENGAGEMENT_SELECT });
    if (!engagement) throw new NotFoundException(MESSAGE_INTROUVABLE);
    if (!statutsPermis.includes(engagement.statut)) {
      throw new ConflictException(
        `Un dossier au statut ${engagement.statut} ne peut pas être ${verbe} (brouillon ou rejeté seulement)`,
      );
    }
    if (engagement.version !== version) throw new ConflictException(MESSAGE_VERSION);
    return engagement;
  }

  /** Mise à jour conditionnée à la version et au statut lus : une requête rejouée échoue (409). */
  private async transition(
    tx: Tx,
    id: string,
    version: number,
    statut: StatutEngagement,
    data: Prisma.EngagementDepenseUncheckedUpdateManyInput,
  ): Promise<void> {
    const { count } = await tx.engagementDepense.updateMany({
      where: { id, version, statut },
      data: { ...data, version: { increment: 1 } },
    });
    if (count !== 1) throw new ConflictException(MESSAGE_VERSION);
  }

  private async historiser(
    tx: Tx,
    engagementId: string,
    action: ActionEngagement,
    statutAvant: StatutEngagement | null,
    statutApres: StatutEngagement,
    user: Appelant,
    motif: string | null = null,
    details?: Prisma.InputJsonObject,
  ): Promise<void> {
    await tx.historiqueEngagement.create({
      data: { engagementId, action, statutAvant, statutApres, motif, details, acteurId: user.id },
    });
  }

  /** Comptes ayant constitué le dossier : créateur, auteurs des modifications, transmissions et pièces. */
  private async acteursConstitution(tx: Tx, engagement: LigneEngagement): Promise<Set<string>> {
    const [historique, pieces] = await Promise.all([
      tx.historiqueEngagement.findMany({
        where: { engagementId: engagement.id, action: { in: [...ACTIONS_CONSTITUTION] } },
        select: { acteurId: true },
      }),
      tx.pieceDepense.findMany({ where: { engagementId: engagement.id }, select: { ajouteParId: true } }),
    ]);
    return new Set([
      engagement.createurId,
      ...historique.map((h) => h.acteurId),
      ...pieces.map((p) => p.ajouteParId),
    ]);
  }

  /**
   * Séparation des rôles (REGLES § 6.3) : 403 si l'appelant a constitué le
   * dossier, ou s'il a déjà décidé à une autre étape de ce dossier.
   */
  private async verifierSeparation(tx: Tx, engagement: LigneEngagement, user: Appelant): Promise<void> {
    if ((await this.acteursConstitution(tx, engagement)).has(user.id)) {
      throw new ForbiddenException('Vous avez constitué ce dossier : vous ne pouvez pas le valider');
    }
    const decisions = await tx.historiqueEngagement.findMany({
      where: {
        engagementId: engagement.id,
        acteurId: user.id,
        action: {
          in: [
            ActionEngagement.VISA,
            ActionEngagement.SIGNATURE,
            ActionEngagement.PRISE_EN_CHARGE,
            ActionEngagement.REJET,
          ],
        },
      },
      select: { action: true, statutAvant: true },
    });
    const autreEtape = decisions.some((d) => {
      const etape = d.action === ActionEngagement.REJET ? d.statutAvant : STATUT_DE_DECISION[d.action];
      return etape !== engagement.statut;
    });
    if (autreEtape) {
      throw new ForbiddenException('Vous êtes déjà intervenu à une autre étape de ce dossier');
    }
  }

  /** Notifie les comptes actifs des rôles de l'étape suivante, hors acteurs de la constitution. */
  private async notifierRoles(
    tx: Tx,
    engagement: LigneEngagement,
    roles: readonly string[],
    acteurId: string,
    titre: string,
  ): Promise<void> {
    const exclus = await this.acteursConstitution(tx, engagement);
    const comptes = await tx.utilisateur.findMany({
      where: { estActif: true, roles: { some: { role: { nomRole: { in: [...roles] } } } } },
      select: { id: true },
    });
    await this.notifier(
      tx,
      engagement,
      comptes.map((c) => c.id).filter((idCompte) => !exclus.has(idCompte)),
      acteurId,
      titre,
    );
  }

  private async notifier(
    tx: Tx,
    engagement: LigneEngagement,
    destinataires: string[],
    acteurId: string,
    titre: string,
    message?: string,
  ): Promise<void> {
    const ids = destinataires.filter((idCompte) => idCompte !== acteurId);
    if (ids.length === 0) return;
    await this.notifications.notifier(
      tx,
      {
        destinataireIds: ids,
        categorie: CategorieNotification.FINANCE,
        titre: `${titre} ${engagement.numero ?? ''}`.trim().slice(0, 200),
        message: (message ?? `${engagement.objet} — ${engagement.montant.toString()} GNF`).slice(0, 2000),
        lien: `/engagements-depense/${engagement.id}`,
        entity: 'EngagementDepense',
        entityId: engagement.id,
      },
      acteurId,
    );
  }

  private versDto(l: LigneEngagement): EngagementResponseDto {
    return { ...l, montant: l.montant.toFixed(2) };
  }

  private versPiece(p: LignePiece): PieceEngagementDto {
    const { id: fichierId, ...fichier } = p.fichier;
    return {
      fichierId,
      ...fichier,
      pieceExigeeId: p.pieceExigeeId,
      ajouteParId: p.ajouteParId,
      ajouteLe: p.createdAt,
    };
  }
}
