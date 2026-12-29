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
import {
  ActionOrdreRecettes,
  CategorieNotification,
  OrigineRecette,
  Prisma,
  StatutOrdreRecettes,
} from '@prisma/client';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { AuditService } from '../../common/audit/audit.service';
import { PrismaService } from '../../database/prisma/prisma.service';
import { NumerotationService } from '../../documents/numerotation.service';
import { NotificationsService } from '../../notifications/notifications.service';
import { StorageService } from '../../storage/storage.service';
import { ACTEUR_SELECT } from '../common/acteur.dto';
import { CONFIG_RECETTES, type ConfigRecettes } from './recettes.config';
import {
  AjouterPieceOrdreRecettesDto,
  AnnulerOrdreRecettesDto,
  CreerOrdreRecettesDto,
  ListOrdresRecettesQueryDto,
  ModifierOrdreRecettesDto,
  OrdreRecettesDetailDto,
  OrdreRecettesResponseDto,
  PaginatedOrdresRecettesResponseDto,
  PieceOrdreRecettesDto,
  RecouvrerOrdreRecettesDto,
  VersionOrdreRecettesDto,
} from './dto/ordres-recettes.dto';

type Appelant = Pick<AuthenticatedUser, 'id' | 'roles'>;
type Tx = Prisma.TransactionClient;

/**
 * Registre de numérotation (B-06a) des ordres de recettes, créé par
 * l'administrateur (`POST /registres-numerotation`, préfixe au choix, ex. OR) :
 * aucun n'est créé par le seed.
 */
export const REGISTRE_ORDRES_RECETTES = 'ORDRES_RECETTES';

/** Statuts où une pièce peut encore être jointe. */
const STATUTS_PIECES: readonly StatutOrdreRecettes[] = [
  StatutOrdreRecettes.BROUILLON,
  StatutOrdreRecettes.EMIS,
];
/** Statuts annulables (un ordre recouvré ne s'annule pas). */
const STATUTS_ANNULABLES: readonly StatutOrdreRecettes[] = [
  StatutOrdreRecettes.BROUILLON,
  StatutOrdreRecettes.EMIS,
];
/** Actions qui font d'un compte un auteur de l'ordre (séparation des rôles). */
const ACTIONS_SAISIE: readonly ActionOrdreRecettes[] = [
  ActionOrdreRecettes.CREATION,
  ActionOrdreRecettes.MODIFICATION,
  ActionOrdreRecettes.EMISSION,
];

const ORDRE_SELECT = {
  id: true,
  numero: true,
  objet: true,
  origine: true,
  debiteur: true,
  montant: true,
  exercice: true,
  imputationBudgetaire: true,
  observations: true,
  statut: true,
  dateRecouvrement: true,
  referenceRecouvrement: true,
  motifAnnulation: true,
  createurId: true,
  version: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.OrdreRecettesSelect;

type LigneOrdre = Prisma.OrdreRecettesGetPayload<{ select: typeof ORDRE_SELECT }>;

const CHAMPS_MODIFIABLES = [
  'objet',
  'origine',
  'debiteur',
  'montant',
  'exercice',
  'imputationBudgetaire',
  'observations',
] as const;

const PIECE_SELECT = {
  ajouteParId: true,
  createdAt: true,
  fichier: { select: { id: true, nomOriginal: true, typeMime: true, taille: true, sha256: true } },
} satisfies Prisma.PieceOrdreRecettesSelect;

type LignePiece = Prisma.PieceOrdreRecettesGetPayload<{ select: typeof PIECE_SELECT }>;

/** Machine chargée ou réseau lent : délais explicites plutôt que les 2 s par défaut de Prisma. */
const OPTIONS_TX = { timeout: 15_000, maxWait: 5_000 };
const MESSAGE_INTROUVABLE = 'Ordre de recettes introuvable';
const MESSAGE_VERSION = 'L’ordre a été modifié entre-temps : relire puis recommencer';
const MESSAGE_DEBITEUR = 'Une recette d’origine AUTRE désigne sa partie versante (debiteur)';

/** Date du jour (UTC = heure de Conakry), au format AAAA-MM-JJ. */
export function aujourdhui(maintenant = new Date()): string {
  return maintenant.toISOString().slice(0, 10);
}

/**
 * Ordre de recettes (chantier F-05) : saisi en brouillon par la DAF, émis
 * (numéro contrôlé, signataires notifiés), recouvré par l'agence comptable,
 * ou annulé avec motif.
 *
 * - les frais d'inscription et de réinscription, payés sur
 *   parcoursupguinee.org, ne sont pas des recettes de l'ISSEG : aucune
 *   origine ne les représente ;
 * - **séparation des rôles** : un compte qui a saisi, modifié ou émis l'ordre
 *   ne constate pas son recouvrement ;
 * - **verrou optimiste** (`version`) sur toute mutation, transitions
 *   conditionnées au statut lu ; aucun rejeu automatique ;
 * - historique de chaque action, audit dans la transaction, notifications
 *   (catégorie FINANCE).
 */
@Injectable()
export class OrdresRecettesService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly numerotation: NumerotationService,
    private readonly storage: StorageService,
    private readonly notifications: NotificationsService,
    @Inject(CONFIG_RECETTES) private readonly config: ConfigRecettes,
  ) {}

  onModuleInit(): void {
    this.storage.enregistrerRegleAcces('OrdreRecettes', async (utilisateur, fichier) => {
      if (!fichier.entityId || !this.aUnRole(utilisateur, this.rolesLecture())) return false;
      // Le rattachement se vérifie ici : entity/entityId ne prouvent rien seuls.
      const piece = await this.prisma.pieceOrdreRecettes.findUnique({
        where: { fichierId: fichier.id },
        select: { ordreId: true },
      });
      return piece?.ordreId === fichier.entityId;
    });
  }

  rolesSaisie(): readonly string[] {
    return this.config.rolesSaisie;
  }

  rolesRecouvrement(): readonly string[] {
    return this.config.rolesRecouvrement;
  }

  /** Pièces : saisie (justificatifs) et agence comptable (avis de crédit). */
  rolesPieces(): readonly string[] {
    return [...new Set([...this.config.rolesSaisie, ...this.config.rolesRecouvrement])];
  }

  /** Lecture : rôles de lecture configurés et tous les rôles d'action. */
  rolesLecture(): readonly string[] {
    const c = this.config;
    return [
      ...new Set([
        ...c.rolesLecture,
        ...c.rolesSaisie,
        ...c.rolesSignataires,
        ...c.rolesRecouvrement,
        ...c.rolesSubventions,
      ]),
    ];
  }

  // ── Saisie (DAF) ─────────────────────────────────────────────────────────

  async creer(dto: CreerOrdreRecettesDto, user: Appelant): Promise<OrdreRecettesResponseDto> {
    this.verifierMontant(dto.montant);
    if (dto.origine === OrigineRecette.AUTRE && !dto.debiteur) {
      throw new BadRequestException(MESSAGE_DEBITEUR);
    }
    if (dto.cleIdempotence) {
      const existant = await this.rejouer(dto.cleIdempotence, user);
      if (existant) return existant;
    }
    try {
      const cree = await this.prisma.$transaction(async (tx) => {
        const ordre = await tx.ordreRecettes.create({
          data: {
            objet: dto.objet,
            origine: dto.origine,
            debiteur: dto.debiteur ?? null,
            montant: new Prisma.Decimal(dto.montant),
            exercice: dto.exercice,
            imputationBudgetaire: dto.imputationBudgetaire ?? null,
            observations: dto.observations ?? null,
            createurId: user.id,
            cleIdempotence: dto.cleIdempotence ?? null,
          },
          select: ORDRE_SELECT,
        });
        await this.historiser(tx, ordre.id, ActionOrdreRecettes.CREATION, null, ordre.statut, user);
        await this.audit.record(tx, {
          action: 'CREATE',
          entity: 'OrdreRecettes',
          entityId: ordre.id,
          actorId: user.id,
          details: {
            montant: ordre.montant.toString(),
            origine: ordre.origine,
            exercice: ordre.exercice,
            statut: ordre.statut,
          },
        });
        return ordre;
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

  /** Modification d'un brouillon (historisée, valeurs avant / après). */
  async modifier(id: string, dto: ModifierOrdreRecettesDto, user: Appelant): Promise<OrdreRecettesDetailDto> {
    if (dto.montant !== undefined) this.verifierMontant(dto.montant);
    await this.prisma.$transaction(async (tx) => {
      const actuel = await this.charger(tx, id, dto.version, [StatutOrdreRecettes.BROUILLON], 'modifié');
      const avant: Record<string, string | number | null> = {};
      const apres: Record<string, string | number | null> = {};
      const data: Prisma.OrdreRecettesUncheckedUpdateManyInput = {};
      for (const champ of CHAMPS_MODIFIABLES) {
        const demande = dto[champ];
        if (demande === undefined) continue;
        if (champ === 'montant') {
          if (actuel.montant.equals(new Prisma.Decimal(demande as string))) continue;
          avant.montant = actuel.montant.toString();
          apres.montant = new Prisma.Decimal(demande as string).toString();
          data.montant = new Prisma.Decimal(demande as string);
          continue;
        }
        if (demande === actuel[champ]) continue;
        avant[champ] = actuel[champ];
        apres[champ] = demande;
        (data as Record<string, unknown>)[champ] = demande;
      }
      const champs = Object.keys(apres);
      if (champs.length === 0) {
        throw new BadRequestException('Aucune modification par rapport à l’ordre actuel');
      }
      const origine = dto.origine ?? actuel.origine;
      const debiteur = dto.debiteur !== undefined ? dto.debiteur : actuel.debiteur;
      if (origine === OrigineRecette.AUTRE && !debiteur) throw new BadRequestException(MESSAGE_DEBITEUR);
      await this.transition(tx, id, dto.version, actuel.statut, data);
      await this.historiser(
        tx,
        id,
        ActionOrdreRecettes.MODIFICATION,
        actuel.statut,
        actuel.statut,
        user,
        null,
        { avant, apres },
      );
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'OrdreRecettes',
        entityId: id,
        actorId: user.id,
        details: { operation: 'modification', champs },
      });
    }, OPTIONS_TX);
    return this.detail(id);
  }

  /**
   * Joint une pièce déposée par `POST /fichiers` (B-04) pour cet ordre
   * (`entity=OrdreRecettes`, `entityId`), par le compte qui la joint. Ordre
   * en brouillon ou émis. Aucun retrait.
   */
  async ajouterPiece(
    id: string,
    dto: AjouterPieceOrdreRecettesDto,
    user: Appelant,
  ): Promise<PieceOrdreRecettesDto> {
    const piece = await this.prisma.$transaction(async (tx) => {
      const ordre = await tx.ordreRecettes.findUnique({ where: { id }, select: { statut: true } });
      if (!ordre) throw new NotFoundException(MESSAGE_INTROUVABLE);
      if (!STATUTS_PIECES.includes(ordre.statut)) {
        throw new ConflictException(`Pièce refusée : l’ordre est au statut ${ordre.statut}`);
      }
      const fichier = await tx.fichierStocke.findUnique({
        where: { id: dto.fichierId },
        select: { deposeParId: true, entity: true, entityId: true, pieceRecette: { select: { id: true } } },
      });
      if (!fichier || fichier.deposeParId !== user.id) {
        throw new NotFoundException('Fichier introuvable parmi vos dépôts');
      }
      if (fichier.entity !== 'OrdreRecettes' || fichier.entityId !== id) {
        throw new UnprocessableEntityException(
          'Le fichier doit être déposé pour cet ordre (entity=OrdreRecettes, entityId=identifiant de l’ordre)',
        );
      }
      if (fichier.pieceRecette) throw new ConflictException('Fichier déjà joint à cet ordre');
      const cree = await tx.pieceOrdreRecettes.create({
        data: { ordreId: id, fichierId: dto.fichierId, ajouteParId: user.id },
        select: PIECE_SELECT,
      });
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'OrdreRecettes',
        entityId: id,
        actorId: user.id,
        details: { operation: 'piece', fichierId: dto.fichierId },
      });
      return cree;
    }, OPTIONS_TX);
    return this.versPiece(piece);
  }

  /** Émission : numéro contrôlé, signataires et agence comptable notifiés. */
  async emettre(id: string, dto: VersionOrdreRecettesDto, user: Appelant): Promise<OrdreRecettesResponseDto> {
    const emis = await this.prisma.$transaction(async (tx) => {
      const actuel = await this.charger(tx, id, dto.version, [StatutOrdreRecettes.BROUILLON], 'émis');
      const registre = await tx.registreNumerotation.findUnique({
        where: { code: REGISTRE_ORDRES_RECETTES },
        select: { actif: true },
      });
      if (!registre?.actif) {
        throw new ConflictException(
          `Le registre de numérotation ${REGISTRE_ORDRES_RECETTES} n'existe pas ou est inactif : ` +
            "l'administrateur doit le créer ou le réactiver (Administration, Registres) avant toute émission.",
        );
      }
      const numero = await this.numerotation.attribuer(tx, REGISTRE_ORDRES_RECETTES, new Date());
      await this.transition(tx, id, dto.version, actuel.statut, {
        statut: StatutOrdreRecettes.EMIS,
        numero: numero.numero,
        registreNumerotationId: numero.registreId,
        annee: numero.annee,
        sequence: numero.sequence,
      });
      await this.historiser(
        tx,
        id,
        ActionOrdreRecettes.EMISSION,
        actuel.statut,
        StatutOrdreRecettes.EMIS,
        user,
      );
      const apres = await tx.ordreRecettes.findUniqueOrThrow({ where: { id }, select: ORDRE_SELECT });
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'OrdreRecettes',
        entityId: id,
        actorId: user.id,
        details: { operation: 'emission', numero: apres.numero, statut: apres.statut },
      });
      const destinataires = await this.comptesDesRoles(tx, [
        ...this.config.rolesSignataires,
        ...this.config.rolesRecouvrement,
      ]);
      await this.notifier(tx, apres, destinataires, user.id, 'Ordre de recettes émis');
      return apres;
    }, OPTIONS_TX);
    return this.versDto(emis);
  }

  // ── Recouvrement (agence comptable) ──────────────────────────────────────

  async recouvrer(
    id: string,
    dto: RecouvrerOrdreRecettesDto,
    user: Appelant,
  ): Promise<OrdreRecettesResponseDto> {
    if (dto.dateRecouvrement > aujourdhui()) {
      throw new BadRequestException('La date de recouvrement ne peut pas être dans le futur');
    }
    const recouvre = await this.prisma.$transaction(async (tx) => {
      const actuel = await this.charger(tx, id, dto.version, [StatutOrdreRecettes.EMIS], 'recouvré');
      if ((await this.acteursSaisie(tx, actuel)).has(user.id)) {
        throw new ForbiddenException(
          'Vous avez saisi ou émis cet ordre : vous ne pouvez pas en constater le recouvrement',
        );
      }
      await this.transition(tx, id, dto.version, actuel.statut, {
        statut: StatutOrdreRecettes.RECOUVRE,
        dateRecouvrement: new Date(`${dto.dateRecouvrement}T00:00:00Z`),
        referenceRecouvrement: dto.reference ?? null,
      });
      await this.historiser(
        tx,
        id,
        ActionOrdreRecettes.RECOUVREMENT,
        actuel.statut,
        StatutOrdreRecettes.RECOUVRE,
        user,
        null,
        { dateRecouvrement: dto.dateRecouvrement, reference: dto.reference ?? null },
      );
      const apres = await tx.ordreRecettes.findUniqueOrThrow({ where: { id }, select: ORDRE_SELECT });
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'OrdreRecettes',
        entityId: id,
        actorId: user.id,
        details: { operation: 'recouvrement', dateRecouvrement: dto.dateRecouvrement, statut: apres.statut },
      });
      await this.notifier(
        tx,
        apres,
        [...(await this.acteursSaisie(tx, apres))],
        user.id,
        'Recette recouvrée',
      );
      return apres;
    }, OPTIONS_TX);
    return this.versDto(recouvre);
  }

  /** Annulation motivée d'un brouillon ou d'un ordre émis (pas d'un ordre recouvré). */
  async annuler(id: string, dto: AnnulerOrdreRecettesDto, user: Appelant): Promise<OrdreRecettesResponseDto> {
    const annule = await this.prisma.$transaction(async (tx) => {
      const actuel = await this.charger(tx, id, dto.version, STATUTS_ANNULABLES, 'annulé');
      await this.transition(tx, id, dto.version, actuel.statut, {
        statut: StatutOrdreRecettes.ANNULE,
        motifAnnulation: dto.motif,
      });
      await this.historiser(
        tx,
        id,
        ActionOrdreRecettes.ANNULATION,
        actuel.statut,
        StatutOrdreRecettes.ANNULE,
        user,
        dto.motif,
      );
      const apres = await tx.ordreRecettes.findUniqueOrThrow({ where: { id }, select: ORDRE_SELECT });
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'OrdreRecettes',
        entityId: id,
        actorId: user.id,
        details: { operation: 'annulation', statutAvant: actuel.statut, statut: apres.statut },
      });
      if (actuel.statut === StatutOrdreRecettes.EMIS) {
        const destinataires = await this.comptesDesRoles(tx, [
          ...this.config.rolesSignataires,
          ...this.config.rolesRecouvrement,
        ]);
        await this.notifier(tx, apres, destinataires, user.id, 'Ordre de recettes annulé', dto.motif);
      }
      return apres;
    }, OPTIONS_TX);
    return this.versDto(annule);
  }

  // ── Lecture ──────────────────────────────────────────────────────────────

  async lister(query: ListOrdresRecettesQueryDto): Promise<PaginatedOrdresRecettesResponseDto> {
    const filtres: Prisma.OrdreRecettesWhereInput[] = [];
    if (query.statut) filtres.push({ statut: query.statut });
    if (query.origine) filtres.push({ origine: query.origine });
    if (query.exercice !== undefined) filtres.push({ exercice: query.exercice });
    if (query.q) {
      filtres.push({
        OR: (['numero', 'objet', 'debiteur'] as const).map((champ) => ({
          [champ]: { contains: query.q, mode: 'insensitive' as const },
        })),
      });
    }
    const where: Prisma.OrdreRecettesWhereInput = filtres.length > 0 ? { AND: filtres } : {};
    const { page, limit } = query;
    const [lignes, total] = await Promise.all([
      this.prisma.ordreRecettes.findMany({
        where,
        select: ORDRE_SELECT,
        orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.ordreRecettes.count({ where }),
    ]);
    return {
      data: lignes.map((l) => this.versDto(l)),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  async detail(id: string): Promise<OrdreRecettesDetailDto> {
    const ordre = await this.prisma.ordreRecettes.findUnique({
      where: { id },
      select: {
        ...ORDRE_SELECT,
        pieces: { select: PIECE_SELECT, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] },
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
    if (!ordre) throw new NotFoundException(MESSAGE_INTROUVABLE);
    const { pieces, historique, ...ligne } = ordre;
    return { ...this.versDto(ligne), pieces: pieces.map((p) => this.versPiece(p)), historique };
  }

  // ── Outils ───────────────────────────────────────────────────────────────

  private aUnRole(user: Pick<AuthenticatedUser, 'roles'>, roles: readonly string[]): boolean {
    return user.roles.some((role) => roles.includes(role));
  }

  private verifierMontant(montant: string): void {
    if (new Prisma.Decimal(montant).lte(0)) {
      throw new BadRequestException('Le montant doit être strictement positif');
    }
  }

  private async rejouer(cle: string, user: Appelant): Promise<OrdreRecettesResponseDto | null> {
    const existant = await this.prisma.ordreRecettes.findUnique({
      where: { cleIdempotence: cle },
      select: ORDRE_SELECT,
    });
    if (!existant) return null;
    if (existant.createurId !== user.id) {
      throw new ConflictException('Clé d’idempotence déjà utilisée pour un autre ordre');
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
    statutsPermis: readonly StatutOrdreRecettes[],
    verbe: string,
  ): Promise<LigneOrdre> {
    const ordre = await tx.ordreRecettes.findUnique({ where: { id }, select: ORDRE_SELECT });
    if (!ordre) throw new NotFoundException(MESSAGE_INTROUVABLE);
    if (!statutsPermis.includes(ordre.statut)) {
      throw new ConflictException(
        `Un ordre au statut ${ordre.statut} ne peut pas être ${verbe} (${statutsPermis.join(' ou ')} seulement)`,
      );
    }
    if (ordre.version !== version) throw new ConflictException(MESSAGE_VERSION);
    return ordre;
  }

  /** Mise à jour conditionnée à la version et au statut lus : une requête rejouée échoue (409). */
  private async transition(
    tx: Tx,
    id: string,
    version: number,
    statut: StatutOrdreRecettes,
    data: Prisma.OrdreRecettesUncheckedUpdateManyInput,
  ): Promise<void> {
    const { count } = await tx.ordreRecettes.updateMany({
      where: { id, version, statut },
      data: { ...data, version: { increment: 1 } },
    });
    if (count !== 1) throw new ConflictException(MESSAGE_VERSION);
  }

  private async historiser(
    tx: Tx,
    ordreId: string,
    action: ActionOrdreRecettes,
    statutAvant: StatutOrdreRecettes | null,
    statutApres: StatutOrdreRecettes,
    user: Appelant,
    motif: string | null = null,
    details?: Prisma.InputJsonObject,
  ): Promise<void> {
    await tx.historiqueOrdreRecettes.create({
      data: { ordreId, action, statutAvant, statutApres, motif, details, acteurId: user.id },
    });
  }

  /** Comptes ayant saisi, modifié ou émis l'ordre. */
  private async acteursSaisie(tx: Tx, ordre: LigneOrdre): Promise<Set<string>> {
    const historique = await tx.historiqueOrdreRecettes.findMany({
      where: { ordreId: ordre.id, action: { in: [...ACTIONS_SAISIE] } },
      select: { acteurId: true },
    });
    return new Set([ordre.createurId, ...historique.map((h) => h.acteurId)]);
  }

  private async comptesDesRoles(tx: Tx, roles: readonly string[]): Promise<string[]> {
    const comptes = await tx.utilisateur.findMany({
      where: { estActif: true, roles: { some: { role: { nomRole: { in: [...new Set(roles)] } } } } },
      select: { id: true },
    });
    return comptes.map((c) => c.id);
  }

  private async notifier(
    tx: Tx,
    ordre: LigneOrdre,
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
        titre: `${titre} ${ordre.numero ?? ''}`.trim().slice(0, 200),
        message: (
          message ?? `${ordre.objet} — ${ordre.montant.toString()} GNF (exercice ${ordre.exercice})`
        ).slice(0, 2000),
        lien: `/ordres-recettes/${ordre.id}`,
        entity: 'OrdreRecettes',
        entityId: ordre.id,
      },
      acteurId,
    );
  }

  private versDto(l: LigneOrdre): OrdreRecettesResponseDto {
    return {
      ...l,
      montant: l.montant.toFixed(2),
      dateRecouvrement: l.dateRecouvrement ? l.dateRecouvrement.toISOString().slice(0, 10) : null,
    };
  }

  private versPiece(p: LignePiece): PieceOrdreRecettesDto {
    const { id: fichierId, ...fichier } = p.fichier;
    return { fichierId, ...fichier, ajouteParId: p.ajouteParId, ajouteLe: p.createdAt };
  }
}
