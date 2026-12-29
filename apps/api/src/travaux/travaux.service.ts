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
  CategorieNotification,
  Prisma,
  StatutDemandeTravaux,
  StatutDevisTravaux,
  TypePieceTravaux,
} from '@prisma/client';
import type { AuthenticatedUser } from '../auth/interfaces/auth.interfaces';
import { AuditService } from '../common/audit/audit.service';
import { PrismaService } from '../database/prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { StorageService } from '../storage/storage.service';
import {
  AjouterPieceTravauxDto,
  AnnulerTravauxDto,
  CloturerTravauxDto,
  ConstaterTravauxDto,
  DeciderDevisDto,
  DemandeTravauxDetailDto,
  DemandeTravauxDto,
  DemarrerTravauxDto,
  DevisTravauxDto,
  ListDemandesTravauxQueryDto,
  PaginatedDemandesTravauxDto,
  PaginatedDevisAValiderDto,
  PieceTravauxDto,
  RapportTravauxDto,
  SignalerTravauxDto,
  SoumettreDevisDto,
} from './dto/travaux.dto';
import { CONFIG_TRAVAUX, type ConfigTravaux } from './travaux.config';
import { type ActionTravaux, ETATS_FINAUX, TRANSITIONS_TRAVAUX, transitionPermise } from './travaux.etats';
import type { PaginationDto } from '../common/dto/pagination.dto';

type Appelant = Pick<AuthenticatedUser, 'id' | 'roles'>;
type Tx = Prisma.TransactionClient;

/** Le strict nécessaire pour nommer l'auteur d'une action. */
const ACTEUR_SELECT = { nom: true, prenom: true } satisfies Prisma.UtilisateurSelect;

const DEMANDE_SELECT = {
  id: true,
  local: { select: { id: true, code: true, libelle: true, batiment: true } },
  emplacement: true,
  corpsMetier: true,
  description: true,
  urgent: true,
  statut: true,
  signaleParId: true,
  signalePar: { select: ACTEUR_SELECT },
  signalantExterne: true,
  constat: true,
  constateLe: true,
  constatePar: { select: ACTEUR_SELECT },
  ouvriers: true,
  executionLe: true,
  rapport: true,
  termineLe: true,
  clotureLe: true,
  cloturePar: { select: ACTEUR_SELECT },
  motifAnnulation: true,
  version: true,
  createdAt: true,
} satisfies Prisma.DemandeTravauxSelect;

const DEVIS_SELECT = {
  id: true,
  rang: true,
  statut: true,
  montantTotal: true,
  etabliParId: true,
  etabliPar: { select: ACTEUR_SELECT },
  soumisLe: true,
  dispenseSeuil: true,
  decideParId: true,
  decidePar: { select: ACTEUR_SELECT },
  decideLe: true,
  motifRefus: true,
  lignes: {
    select: { ordre: true, libelle: true, quantite: true, prixUnitaire: true, montant: true },
    orderBy: { ordre: 'asc' },
  },
} satisfies Prisma.DevisTravauxSelect;

const PIECE_SELECT = {
  type: true,
  ajouteParId: true,
  createdAt: true,
  fichier: { select: { id: true, nomOriginal: true, typeMime: true, taille: true, sha256: true } },
} satisfies Prisma.PieceTravauxSelect;

type LigneDemande = Prisma.DemandeTravauxGetPayload<{ select: typeof DEMANDE_SELECT }>;
type LigneDevis = Prisma.DevisTravauxGetPayload<{ select: typeof DEVIS_SELECT }>;
type LignePiece = Prisma.PieceTravauxGetPayload<{ select: typeof PIECE_SELECT }>;

const MESSAGE_INTROUVABLE = 'Demande de travaux introuvable';
const MESSAGE_VERSION = 'La demande a été modifiée entre-temps : relire puis recommencer';

/**
 * Demandes de travaux — maintenance des bâtiments (chantier MB-01).
 *
 * Circuit (entretien Groupe 6) : signalement (tout membre du personnel, ou
 * l'accueil pour un appel) → constat → devis en lignes → validation de la DAF
 * ou de son suppléant (dispense éventuelle sous un seuil configurable) →
 * exécution par les ouvriers affectés → rapport d'intervention obligatoire →
 * facture et reçu → clôture. Registre des interventions par local (B-08).
 *
 * Garanties : chaque transition est conditionnée à l'état et à la version lus
 * (verrou optimiste), auditée et faite dans une transaction ; personne ne
 * valide un devis qu'il a établi ni une demande qu'il a signalée ; aucune
 * suppression (annulation motivée). Module distinct du Support IT.
 */
@Injectable()
export class TravauxService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly storage: StorageService,
    @Inject(CONFIG_TRAVAUX) private readonly config: ConfigTravaux,
  ) {}

  onModuleInit(): void {
    // Lecture d'une pièce : lecteurs des demandes, ou signalant pour les photos.
    this.storage.enregistrerRegleAcces('DemandeTravaux', async (utilisateur, fichier) => {
      if (!fichier.entityId) return false;
      // Le rattachement se vérifie ici : entity/entityId ne prouvent rien seuls.
      const piece = await this.prisma.pieceTravaux.findUnique({
        where: { fichierId: fichier.id },
        select: { type: true, demandeId: true, demande: { select: { signaleParId: true } } },
      });
      if (!piece || piece.demandeId !== fichier.entityId) return false;
      if (this.estLecteur(utilisateur)) return true;
      return piece.type === TypePieceTravaux.PHOTO && piece.demande.signaleParId === utilisateur.id;
    });
  }

  // ── Habilitations ────────────────────────────────────────────────────────

  rolesTraitement(): readonly string[] {
    return this.config.rolesTraitement;
  }

  rolesValidation(): readonly string[] {
    return this.config.rolesValidation;
  }

  rolesLecture(): readonly string[] {
    return [
      ...new Set([
        ...this.config.rolesTraitement,
        ...this.config.rolesValidation,
        ...this.config.rolesLecture,
      ]),
    ];
  }

  private aUnRole(user: Pick<AuthenticatedUser, 'roles'>, roles: readonly string[]): boolean {
    return user.roles.some((role) => roles.includes(role));
  }

  private estLecteur(user: Pick<AuthenticatedUser, 'roles'>): boolean {
    return this.aUnRole(user, this.rolesLecture());
  }

  // ── Signalement ──────────────────────────────────────────────────────────

  /**
   * Tout membre du personnel (fiche active) signale, ainsi que les rôles de
   * traitement. L'accueil qui reçoit un appel saisit pour le signalant
   * (`signalantExterne`).
   */
  async signaler(dto: SignalerTravauxDto, user: Appelant): Promise<DemandeTravauxDto> {
    if (!dto.localId && !dto.emplacement) {
      throw new BadRequestException('Indiquer le local ou, à défaut, l’emplacement');
    }
    if (!this.aUnRole(user, this.config.rolesTraitement)) {
      const fiche = await this.prisma.personnel.findUnique({
        where: { userId: user.id },
        select: { actif: true },
      });
      if (!fiche?.actif) {
        throw new ForbiddenException('Signalement réservé au personnel de l’établissement');
      }
    }

    const cree = await this.prisma.$transaction(async (tx) => {
      if (dto.localId) {
        const local = await tx.local.findUnique({ where: { id: dto.localId }, select: { actif: true } });
        if (!local) throw new NotFoundException('Local introuvable');
        if (!local.actif) throw new UnprocessableEntityException('Local désactivé');
      }
      const demande = await tx.demandeTravaux.create({
        data: {
          localId: dto.localId ?? null,
          emplacement: dto.emplacement ?? null,
          corpsMetier: dto.corpsMetier,
          description: dto.description,
          urgent: dto.urgent ?? false,
          signaleParId: user.id,
          signalantExterne: dto.signalantExterne ?? null,
        },
        select: DEMANDE_SELECT,
      });
      await this.audit.record(tx, {
        action: 'CREATE',
        entity: 'DemandeTravaux',
        entityId: demande.id,
        actorId: user.id,
        details: {
          corpsMetier: demande.corpsMetier,
          urgent: demande.urgent,
          localId: demande.local?.id ?? null,
        },
      });
      await this.notifierRoles(
        tx,
        this.config.rolesTraitement,
        user.id,
        demande.id,
        demande.urgent ? 'Travaux urgents signalés' : 'Nouvelle demande de travaux',
        this.resume(demande),
      );
      return demande;
    });
    return this.versDemande(cree);
  }

  // ── Constat et devis ─────────────────────────────────────────────────────

  async constater(id: string, dto: ConstaterTravauxDto, user: Appelant): Promise<DemandeTravauxDto> {
    return this.transition(id, dto.version, 'constater', user, async () => ({
      data: { constat: dto.constat, constateLe: new Date(), constateParId: user.id },
      details: {},
    }));
  }

  /**
   * Devis en lignes : montant de chaque ligne et total calculés par le
   * serveur. Sous le seuil configuré, le devis est validé sans la DAF
   * (`dispenseSeuil`) ; sinon la DAF (ou son suppléant) est notifiée.
   */
  async soumettreDevis(id: string, dto: SoumettreDevisDto, user: Appelant): Promise<DemandeTravauxDetailDto> {
    const lignes = dto.lignes.map((ligne, index) => {
      const quantite = new Prisma.Decimal(ligne.quantite);
      const prixUnitaire = new Prisma.Decimal(ligne.prixUnitaire);
      if (quantite.lte(0)) throw new BadRequestException(`Ligne ${index + 1} : quantité nulle`);
      return {
        ordre: index + 1,
        libelle: ligne.libelle,
        quantite,
        prixUnitaire,
        montant: quantite.mul(prixUnitaire).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP),
      };
    });
    const total = lignes.reduce((somme, l) => somme.add(l.montant), new Prisma.Decimal(0));
    const seuil = this.config.seuilDispenseValidation;
    const dispense = seuil !== null && total.lt(new Prisma.Decimal(seuil));

    await this.prisma.$transaction(async (tx) => {
      const demande = await this.charger(tx, id, dto.version, 'soumettreDevis');
      const rang = (await tx.devisTravaux.count({ where: { demandeId: id } })) + 1;
      const devis = await tx.devisTravaux.create({
        data: {
          demandeId: id,
          rang,
          statut: dispense ? StatutDevisTravaux.VALIDE : StatutDevisTravaux.A_VALIDER,
          montantTotal: total,
          etabliParId: user.id,
          dispenseSeuil: dispense,
          decideLe: dispense ? new Date() : null,
          lignes: { create: lignes },
        },
        select: { id: true },
      });
      await this.ecrire(
        tx,
        id,
        dto.version,
        dispense ? 'validerDevis' : 'soumettreDevis',
        {},
        // Dispense : la demande passe directement à DEVIS_VALIDE.
        dispense ? StatutDemandeTravaux.CONSTATEE : undefined,
      );
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'DemandeTravaux',
        entityId: id,
        actorId: user.id,
        details: {
          operation: 'devis',
          devisId: devis.id,
          rang,
          montantTotal: total.toFixed(2),
          dispenseSeuil: dispense,
        },
      });
      if (!dispense) {
        await this.notifierRoles(
          tx,
          this.config.rolesValidation,
          user.id,
          id,
          'Devis de travaux à valider',
          `${this.resume(demande)} — ${total.toFixed(2)} GNF`,
        );
      }
    });
    return this.detail(id, user);
  }

  /** Validation ou refus par la DAF (ou son suppléant) ; jamais par l'auteur du devis ni le signalant. */
  async deciderDevis(
    id: string,
    devisId: string,
    dto: DeciderDevisDto,
    user: Appelant,
  ): Promise<DemandeTravauxDetailDto> {
    const action: ActionTravaux = dto.decision === 'VALIDE' ? 'validerDevis' : 'refuserDevis';
    await this.prisma.$transaction(async (tx) => {
      const demande = await this.charger(tx, id, dto.version, action);
      const devis = await tx.devisTravaux.findUnique({
        where: { id: devisId },
        select: { demandeId: true, statut: true, etabliParId: true },
      });
      if (!devis || devis.demandeId !== id) throw new NotFoundException('Devis introuvable');
      if (devis.statut !== StatutDevisTravaux.A_VALIDER) throw new ConflictException('Devis déjà décidé');
      if (devis.etabliParId === user.id || demande.signaleParId === user.id) {
        throw new ForbiddenException('Séparation des rôles : vous ne pouvez pas décider ce devis');
      }
      const { count } = await tx.devisTravaux.updateMany({
        where: { id: devisId, statut: StatutDevisTravaux.A_VALIDER },
        data: {
          statut: dto.decision === 'VALIDE' ? StatutDevisTravaux.VALIDE : StatutDevisTravaux.REFUSE,
          decideParId: user.id,
          decideLe: new Date(),
          motifRefus: dto.decision === 'REFUSE' ? (dto.motif as string) : null,
        },
      });
      if (count !== 1) throw new ConflictException('Devis déjà décidé');
      await this.ecrire(tx, id, dto.version, action, {});
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'DemandeTravaux',
        entityId: id,
        actorId: user.id,
        details: { operation: 'decision-devis', devisId, decision: dto.decision },
      });
      await this.notifications.notifier(
        tx,
        {
          destinataireIds: [devis.etabliParId],
          categorie: CategorieNotification.TRAVAUX,
          titre: dto.decision === 'VALIDE' ? 'Devis de travaux validé' : 'Devis de travaux refusé',
          message:
            dto.decision === 'VALIDE'
              ? this.resume(demande)
              : `${this.resume(demande)} — motif : ${dto.motif as string}`,
          lien: `/travaux/${id}`,
          entity: 'DemandeTravaux',
          entityId: id,
        },
        user.id,
      );
    });
    return this.detail(id, user);
  }

  // ── Exécution, rapport, clôture, annulation ──────────────────────────────

  async demarrer(id: string, dto: DemarrerTravauxDto, user: Appelant): Promise<DemandeTravauxDto> {
    return this.transition(id, dto.version, 'demarrer', user, async () => ({
      data: { ouvriers: dto.ouvriers, executionLe: new Date() },
      details: { ouvriers: dto.ouvriers.length },
    }));
  }

  async terminer(id: string, dto: RapportTravauxDto, user: Appelant): Promise<DemandeTravauxDto> {
    return this.transition(id, dto.version, 'terminer', user, async () => ({
      data: { rapport: dto.rapport, termineLe: new Date() },
      details: {},
    }));
  }

  /**
   * Clôture après facture et reçu : les deux pièces sont exigées quand le
   * devis validé n'est pas nul (règle configurable). Le signalant est notifié.
   */
  async cloturer(id: string, dto: CloturerTravauxDto, user: Appelant): Promise<DemandeTravauxDto> {
    return this.transition(id, dto.version, 'cloturer', user, async (tx, demande) => {
      if (this.config.cloturePiecesObligatoires) {
        const devis = await tx.devisTravaux.findFirst({
          where: { demandeId: id, statut: StatutDevisTravaux.VALIDE },
          select: { montantTotal: true },
          orderBy: { rang: 'desc' },
        });
        if (devis && devis.montantTotal.gt(0)) {
          const types = await tx.pieceTravaux.findMany({
            where: { demandeId: id, type: { in: [TypePieceTravaux.FACTURE, TypePieceTravaux.RECU] } },
            select: { type: true },
          });
          const manquantes = [TypePieceTravaux.FACTURE, TypePieceTravaux.RECU].filter(
            (type) => !types.some((p) => p.type === type),
          );
          if (manquantes.length > 0) {
            throw new UnprocessableEntityException(
              `Pièce(s) manquante(s) pour clore : ${manquantes.join(', ')}`,
            );
          }
        }
      }
      await this.notifierSignalant(tx, demande, user.id, 'Travaux terminés', this.resume(demande));
      return { data: { clotureLe: new Date(), clotureParId: user.id }, details: {} };
    });
  }

  /**
   * Annulation motivée avant l'exécution : par le traitement à tout moment, par
   * le signalant tant que la demande n'est pas constatée.
   */
  async annuler(id: string, dto: AnnulerTravauxDto, user: Appelant): Promise<DemandeTravauxDto> {
    return this.transition(id, dto.version, 'annuler', user, async (tx, demande) => {
      const traitement = this.aUnRole(user, this.config.rolesTraitement);
      const signalant = demande.signaleParId === user.id && demande.statut === StatutDemandeTravaux.SIGNALEE;
      if (!traitement && !signalant) {
        throw new ForbiddenException(
          'Annulation réservée au chargé des travaux (ou au signalant avant le constat)',
        );
      }
      await tx.devisTravaux.updateMany({
        where: { demandeId: id, statut: StatutDevisTravaux.A_VALIDER },
        data: { statut: StatutDevisTravaux.REFUSE, motifRefus: 'Demande annulée', decideLe: new Date() },
      });
      if (demande.signaleParId !== user.id) {
        await this.notifierSignalant(
          tx,
          demande,
          user.id,
          'Demande de travaux annulée',
          `${this.resume(demande)} — motif : ${dto.motif}`,
        );
      }
      return { data: { motifAnnulation: dto.motif, annuleLe: new Date() }, details: {} };
    });
  }

  // ── Pièces ───────────────────────────────────────────────────────────────

  /**
   * Rattache un fichier déposé par `POST /fichiers` (B-04, entity
   * DemandeTravaux) : le traitement joint tout type de pièce, le signalant
   * seulement des photos. Aucune pièce sur une demande close ou annulée.
   */
  async ajouterPiece(id: string, dto: AjouterPieceTravauxDto, user: Appelant): Promise<PieceTravauxDto> {
    const piece = await this.prisma.$transaction(async (tx) => {
      const demande = await tx.demandeTravaux.findUnique({
        where: { id },
        select: { statut: true, signaleParId: true },
      });
      const traitement = this.aUnRole(user, this.config.rolesTraitement);
      if (!demande || (!traitement && !this.estLecteur(user) && demande.signaleParId !== user.id)) {
        throw new NotFoundException(MESSAGE_INTROUVABLE);
      }
      if (!traitement && !(demande.signaleParId === user.id && dto.type === TypePieceTravaux.PHOTO)) {
        throw new ForbiddenException(
          'Le signalant ne joint que des photos ; les autres pièces relèvent du chargé des travaux',
        );
      }
      if (ETATS_FINAUX.includes(demande.statut)) {
        throw new ConflictException('Demande close ou annulée : aucune pièce ne peut plus y être jointe');
      }
      const fichier = await tx.fichierStocke.findUnique({
        where: { id: dto.fichierId },
        select: { deposeParId: true, entity: true, entityId: true, pieceTravaux: { select: { id: true } } },
      });
      if (!fichier || fichier.deposeParId !== user.id) {
        throw new NotFoundException('Fichier introuvable parmi vos dépôts');
      }
      if (fichier.entity !== 'DemandeTravaux' || fichier.entityId !== id) {
        throw new UnprocessableEntityException(
          'Le fichier doit être déposé pour cette demande (entity=DemandeTravaux, entityId=identifiant de la demande)',
        );
      }
      if (fichier.pieceTravaux) throw new ConflictException('Fichier déjà joint à cette demande');
      const cree = await tx.pieceTravaux.create({
        data: { demandeId: id, fichierId: dto.fichierId, type: dto.type, ajouteParId: user.id },
        select: PIECE_SELECT,
      });
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'DemandeTravaux',
        entityId: id,
        actorId: user.id,
        details: { operation: 'piece', fichierId: dto.fichierId, type: dto.type },
      });
      return cree;
    });
    return this.versPiece(piece);
  }

  // ── Lecture ──────────────────────────────────────────────────────────────

  /** Lecteurs : toutes les demandes (filtres, registre par local) ; autres : leurs signalements. */
  async lister(query: ListDemandesTravauxQueryDto, user: Appelant): Promise<PaginatedDemandesTravauxDto> {
    const where: Prisma.DemandeTravauxWhereInput = {
      ...(this.estLecteur(user) ? {} : { signaleParId: user.id }),
      ...(query.statut ? { statut: query.statut } : {}),
      ...(query.localId ? { localId: query.localId } : {}),
      ...(query.corpsMetier ? { corpsMetier: query.corpsMetier } : {}),
      ...(query.urgent ? { urgent: query.urgent === 'true' } : {}),
    };
    const { page, limit } = query;
    const [lignes, total] = await Promise.all([
      this.prisma.demandeTravaux.findMany({
        where,
        select: DEMANDE_SELECT,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.demandeTravaux.count({ where }),
    ]);
    return {
      data: lignes.map((l) => this.versDemande(l)),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  /** Détail : complet pour les lecteurs ; le signalant voit sa demande et ses photos, sans les devis. */
  async detail(id: string, user: Appelant): Promise<DemandeTravauxDetailDto> {
    const demande = await this.prisma.demandeTravaux.findUnique({
      where: { id },
      select: {
        ...DEMANDE_SELECT,
        devis: { select: DEVIS_SELECT, orderBy: { rang: 'asc' } },
        pieces: { select: PIECE_SELECT, orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] },
      },
    });
    const lecteur = this.estLecteur(user);
    if (!demande || (!lecteur && demande.signaleParId !== user.id)) {
      throw new NotFoundException(MESSAGE_INTROUVABLE);
    }
    const { devis, pieces, ...ligne } = demande;
    return {
      ...this.versDemande(ligne),
      devis: lecteur ? devis.map((d) => this.versDevis(d)) : [],
      pieces: pieces
        .filter((p) => lecteur || p.type === TypePieceTravaux.PHOTO)
        .map((p) => this.versPiece(p)),
    };
  }

  /** Devis en attente de la DAF, du plus ancien au plus récent. */
  async devisAValider(query: PaginationDto): Promise<PaginatedDevisAValiderDto> {
    const where: Prisma.DevisTravauxWhereInput = { statut: StatutDevisTravaux.A_VALIDER };
    const { page, limit } = query;
    const [lignes, total] = await Promise.all([
      this.prisma.devisTravaux.findMany({
        where,
        select: { ...DEVIS_SELECT, demande: { select: DEMANDE_SELECT } },
        orderBy: [{ soumisLe: 'asc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.devisTravaux.count({ where }),
    ]);
    return {
      data: lignes.map(({ demande, ...devis }) => ({
        ...this.versDevis(devis),
        demande: this.versDemande(demande),
      })),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  // ── Outils ───────────────────────────────────────────────────────────────

  /** Charge la demande et vérifie que l'action est permise depuis son état, à la version lue. */
  private async charger(tx: Tx, id: string, version: number, action: ActionTravaux): Promise<LigneDemande> {
    const demande = await tx.demandeTravaux.findUnique({ where: { id }, select: DEMANDE_SELECT });
    if (!demande) throw new NotFoundException(MESSAGE_INTROUVABLE);
    if (!transitionPermise(action, demande.statut)) {
      throw new ConflictException(`Action impossible : la demande est à l'état ${demande.statut}`);
    }
    if (demande.version !== version) throw new ConflictException(MESSAGE_VERSION);
    return demande;
  }

  /**
   * Écriture conditionnée à l'état et à la version : une écriture concurrente
   * fait échouer la seconde (409). `depuis` force l'état de départ attendu
   * (dispense de validation : CONSTATEE → DEVIS_VALIDE).
   */
  private async ecrire(
    tx: Tx,
    id: string,
    version: number,
    action: ActionTravaux,
    data: Prisma.DemandeTravauxUncheckedUpdateManyInput,
    depuis?: StatutDemandeTravaux,
  ): Promise<void> {
    const transition = TRANSITIONS_TRAVAUX[action];
    const { count } = await tx.demandeTravaux.updateMany({
      where: { id, version, statut: depuis ? depuis : { in: [...transition.depuis] } },
      data: { ...data, statut: transition.vers, version: { increment: 1 } },
    });
    if (count !== 1) throw new ConflictException(MESSAGE_VERSION);
  }

  /** Transition simple : contrôle, préparation, écriture, audit, en une transaction. */
  private async transition(
    id: string,
    version: number,
    action: ActionTravaux,
    user: Appelant,
    preparer: (
      tx: Tx,
      demande: LigneDemande,
    ) => Promise<{ data: Prisma.DemandeTravauxUncheckedUpdateManyInput; details: Record<string, unknown> }>,
  ): Promise<DemandeTravauxDto> {
    const apres = await this.prisma.$transaction(async (tx) => {
      const demande = await this.charger(tx, id, version, action);
      const { data, details } = await preparer(tx, demande);
      await this.ecrire(tx, id, version, action, data);
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'DemandeTravaux',
        entityId: id,
        actorId: user.id,
        details: { operation: action, statut: TRANSITIONS_TRAVAUX[action].vers, ...details },
      });
      return tx.demandeTravaux.findUniqueOrThrow({ where: { id }, select: DEMANDE_SELECT });
    });
    return this.versDemande(apres);
  }

  private async notifierRoles(
    tx: Tx,
    roles: readonly string[],
    acteurId: string,
    demandeId: string,
    titre: string,
    message: string,
  ): Promise<void> {
    const comptes = await tx.utilisateur.findMany({
      where: {
        estActif: true,
        id: { not: acteurId },
        roles: { some: { role: { nomRole: { in: [...roles] } } } },
      },
      select: { id: true },
    });
    await this.notifications.notifier(
      tx,
      {
        destinataireIds: comptes.map((c) => c.id),
        categorie: CategorieNotification.TRAVAUX,
        titre,
        message,
        lien: `/travaux/${demandeId}`,
        entity: 'DemandeTravaux',
        entityId: demandeId,
      },
      acteurId,
    );
  }

  private async notifierSignalant(
    tx: Tx,
    demande: LigneDemande,
    acteurId: string,
    titre: string,
    message: string,
  ): Promise<void> {
    if (demande.signaleParId === acteurId) return;
    await this.notifications.notifier(
      tx,
      {
        destinataireIds: [demande.signaleParId],
        categorie: CategorieNotification.TRAVAUX,
        titre,
        message,
        lien: `/travaux/${demande.id}`,
        entity: 'DemandeTravaux',
        entityId: demande.id,
      },
      acteurId,
    );
  }

  /** Libellé court d'une demande pour les notifications (2000 caractères au plus). */
  private resume(demande: LigneDemande): string {
    const lieu = demande.local
      ? `${demande.local.code} (${demande.local.libelle})`
      : (demande.emplacement ?? '');
    return `${demande.corpsMetier} — ${lieu} : ${demande.description}`.slice(0, 1900);
  }

  private versDemande(d: LigneDemande): DemandeTravauxDto {
    return d;
  }

  private versDevis(d: LigneDevis): DevisTravauxDto {
    return {
      ...d,
      montantTotal: d.montantTotal.toFixed(2),
      lignes: d.lignes.map((l) => ({
        ordre: l.ordre,
        libelle: l.libelle,
        quantite: l.quantite.toFixed(2),
        prixUnitaire: l.prixUnitaire.toFixed(2),
        montant: l.montant.toFixed(2),
      })),
    };
  }

  private versPiece(p: LignePiece): PieceTravauxDto {
    const { id: fichierId, ...fichier } = p.fichier;
    return { fichierId, type: p.type, ...fichier, ajouteParId: p.ajouteParId, ajouteLe: p.createdAt };
  }
}
