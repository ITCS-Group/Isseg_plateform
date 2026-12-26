import { createHash } from 'node:crypto';
import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  type OnModuleInit,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  ActionDiplome,
  CategorieNotification,
  Prisma,
  StatutDiplome,
  StatutDocumentGenere,
} from '@prisma/client';
import { metaPagination } from '../../academic/academic.helpers';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { AuditService } from '../../common/audit/audit.service';
import { PrismaService } from '../../database/prisma/prisma.service';
import { DocumentsService, type DocumentPourLecture } from '../../documents/documents.service';
import { NotificationsService } from '../../notifications/notifications.service';
import { CONFIG_DOCUMENTS_OFFICIELS, type ConfigDocumentsOfficiels } from './documents-officiels.config';
import type {
  AnnulationDto,
  DelivranceDto,
  DiplomeDetailDto,
  DiplomeDto,
  DonneesDiplomeDto,
  ElaborerDiplomeDto,
  ListDiplomesQueryDto,
  MesDiplomesQueryDto,
  PaginatedDiplomesResponseDto,
  RejetDto,
  VersionDto,
} from './dto/diplomes.dto';
import { dateIso, ENTITE_DIPLOME, MODELE_DIPLOME, REGISTRE_DIPLOMES } from './types-documents';

type Appelant = Pick<AuthenticatedUser, 'id' | 'roles'>;
type Tx = Prisma.TransactionClient;

/** Signataire de la première signature (sourcé : entretien Groupe 4). */
export const ROLE_SIGNATURE_DEPARTEMENT = 'CHEF_DEPARTEMENT';

const OPTIONS_TX = { timeout: 10_000, maxWait: 5_000 };
const MESSAGE_INTROUVABLE = 'Diplôme introuvable';
const MESSAGE_CONCURRENCE = 'Le diplôme a été modifié entre-temps : relire avant d’agir';
const MESSAGE_EN_VIGUEUR = 'Un diplôme est déjà en cours ou délivré pour cet étudiant et cette année';

const SELECT_RESUME = {
  id: true,
  anneeId: true,
  departementId: true,
  intitule: true,
  mention: true,
  statut: true,
  signeDepartementLe: true,
  signeDepartementParId: true,
  signeDirectionLe: true,
  signeDirectionParId: true,
  version: true,
  createdAt: true,
  etudiant: {
    select: {
      id: true,
      userId: true,
      matriculeUnique: true,
      utilisateur: { select: { nom: true, prenom: true } },
    },
  },
  annee: { select: { libelle: true } },
  document: { select: { id: true, numero: true, statut: true, fichierId: true, revoqueLe: true } },
} satisfies Prisma.DiplomeSelect;

const SELECT_DETAIL = {
  ...SELECT_RESUME,
  donnees: true,
  empreinte: true,
  elaboreParId: true,
  delivreLe: true,
  remisA: true,
  rejeteLe: true,
  motifRejet: true,
  annuleLe: true,
  motifAnnulation: true,
  journal: {
    select: {
      action: true,
      statutAvant: true,
      statutApres: true,
      motif: true,
      acteurId: true,
      createdAt: true,
    },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  },
} satisfies Prisma.DiplomeSelect;

type LigneResume = Prisma.DiplomeGetPayload<{ select: typeof SELECT_RESUME }>;
type LigneDetail = Prisma.DiplomeGetPayload<{ select: typeof SELECT_DETAIL }>;

/** Empreinte SHA-256 des données arrêtées (ordre des clés fixé par la construction). */
export function empreinteDonnees(donnees: Record<string, unknown>): string {
  return createHash('sha256').update(JSON.stringify(donnees), 'utf8').digest('hex');
}

/**
 * Diplômes (chantier S-05). Source : entretien Groupe 4 — « élaborés par la
 * Scolarité, signés par le chef de département puis par le DG ».
 *
 * - Élaboration par la Scolarité : intitulé et mention saisis, identité,
 *   filière et département lus sur l'inscription de l'année d'obtention,
 *   puis figés (`donnees`) avec leur empreinte SHA-256, objet des deux
 *   signatures. Un seul diplôme en vigueur par étudiant et par année.
 * - Signatures ordonnées, chacune tracée (qui, quand, empreinte) : le chef du
 *   département de la filière (`CHEF_DEPARTEMENT`, département dirigé par sa
 *   fiche du personnel active), puis la direction (`DIRECTEUR_GENERAL` par
 *   défaut, configurable). Deux personnes distinctes.
 * - La signature de la direction demande, dans la même transaction, le
 *   document numéroté (registre `DIPLOMES`, modèle `DIPLOME_V1`, B-06) ; la
 *   Scolarité le délivre une fois le PDF archivé (à qui, quand).
 * - Rejet motivé avant la signature de la direction : par la Scolarité, ou
 *   par le signataire attendu (refus de signer). Un nouveau diplôme peut
 *   alors être élaboré.
 * - Annulation motivée après la signature de la direction, délivré ou non
 *   (S-05c) : le document est révoqué (B-06c) dans la même transaction, les
 *   signatures restent tracées et un nouveau diplôme peut être élaboré.
 * - Le contrôle académique (crédits acquis, délibération) n'est pas refait
 *   ici : il relève de la Scolarité qui élabore (hypothèse V1).
 * - Verrou optimiste (`version`), journal, audit et notifications dans la
 *   même transaction.
 */
@Injectable()
export class DiplomesService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly documents: DocumentsService,
    @Inject(CONFIG_DOCUMENTS_OFFICIELS) private readonly config: ConfigDocumentsOfficiels,
  ) {}

  onModuleInit(): void {
    this.documents.enregistrerRegleLecture(MODELE_DIPLOME, (utilisateur, document) =>
      this.peutLireDocument(utilisateur, document),
    );
  }

  rolesElaboration(): readonly string[] {
    return this.config.diplomeRolesElaboration;
  }

  rolesSignatureDirection(): readonly string[] {
    return this.config.diplomeRolesSignatureDirection;
  }

  rolesAnnulation(): readonly string[] {
    return this.config.diplomeRolesAnnulation;
  }

  /** Rôles qui accèdent à la liste (le chef de département, restreint à son département). */
  rolesListe(): readonly string[] {
    return [
      ...new Set([
        ...this.config.diplomeRolesLecture,
        ...this.config.diplomeRolesElaboration,
        ...this.config.diplomeRolesSignatureDirection,
        ...this.config.diplomeRolesAnnulation,
        ROLE_SIGNATURE_DEPARTEMENT,
      ]),
    ];
  }

  // ── Élaboration ──────────────────────────────────────────────────────────

  async elaborer(dto: ElaborerDiplomeDto, user: Appelant): Promise<DiplomeDetailDto> {
    const etudiant = await this.prisma.etudiant.findUnique({
      where: { matriculeUnique: dto.matricule },
      select: {
        id: true,
        matriculeUnique: true,
        ine: true,
        dateNaissance: true,
        utilisateur: { select: { nom: true, prenom: true } },
      },
    });
    if (!etudiant) throw new NotFoundException('Étudiant introuvable pour ce matricule');
    const inscription = await this.prisma.inscription.findUnique({
      where: { etudiantId_anneeId: { etudiantId: etudiant.id, anneeId: dto.anneeId } },
      select: {
        anneeUniversitaire: { select: { libelle: true } },
        classe: {
          select: {
            filiere: {
              select: { code: true, nom: true, departement: { select: { id: true, nom: true } } },
            },
          },
        },
      },
    });
    if (!inscription) {
      throw new UnprocessableEntityException("L'étudiant n'a aucune inscription pour l'année d'obtention");
    }
    const { filiere } = inscription.classe;
    if (!filiere.departement) {
      throw new UnprocessableEntityException(
        `La filière ${filiere.code} n'est rattachée à aucun département : aucun chef de département pour signer`,
      );
    }
    const donnees = {
      intitule: dto.intitule,
      mention: dto.mention ?? null,
      etudiant: {
        nom: etudiant.utilisateur.nom,
        prenom: etudiant.utilisateur.prenom,
        dateNaissance: dateIso(etudiant.dateNaissance),
        matricule: etudiant.matriculeUnique,
        ine: etudiant.ine,
      },
      anneeUniversitaire: inscription.anneeUniversitaire.libelle,
      filiere: { code: filiere.code, nom: filiere.nom },
      departement: filiere.departement.nom,
    } satisfies DonneesDiplomeDto;
    const empreinte = empreinteDonnees(donnees);
    const departementId = filiere.departement.id;

    let id: string;
    try {
      id = await this.prisma.$transaction(async (tx) => {
        const statut = StatutDiplome.ELABORE;
        const cree = await tx.diplome.create({
          data: {
            etudiantId: etudiant.id,
            anneeId: dto.anneeId,
            departementId,
            intitule: dto.intitule,
            mention: dto.mention ?? null,
            donnees,
            empreinte,
            elaboreParId: user.id,
            cleEnVigueur: `${etudiant.id}:${dto.anneeId}`,
            journal: {
              create: { action: ActionDiplome.ELABORATION, statutApres: statut, acteurId: user.id },
            },
          },
          select: { id: true },
        });
        await this.audit.record(tx, {
          action: 'CREATE',
          entity: 'Diplome',
          entityId: cree.id,
          actorId: user.id,
          details: { etudiantId: etudiant.id, anneeId: dto.anneeId, departementId, empreinte },
        });
        await this.notifierComptes(
          tx,
          await this.chefsDuDepartement(tx, departementId),
          cree.id,
          'Diplôme à signer',
          `Diplôme élaboré par la Scolarité, en attente de votre signature : ${dto.intitule}.`,
          user.id,
        );
        return cree.id;
      }, OPTIONS_TX);
    } catch (erreur) {
      if (erreur instanceof Prisma.PrismaClientKnownRequestError && erreur.code === 'P2002') {
        throw new ConflictException(MESSAGE_EN_VIGUEUR);
      }
      throw erreur;
    }
    return this.detailInterne(id);
  }

  // ── Signatures ───────────────────────────────────────────────────────────

  /** Première signature : le chef du département de la filière. */
  async signerDepartement(id: string, dto: VersionDto, user: Appelant): Promise<DiplomeDetailDto> {
    const departementDirige = await this.departementDirige(user);
    await this.prisma.$transaction(async (tx) => {
      const actuel = await this.charger(
        tx,
        id,
        dto.version,
        [StatutDiplome.ELABORE],
        'signé par le département',
      );
      if (!departementDirige || departementDirige !== actuel.departementId) {
        throw new ForbiddenException('Seul le chef du département de la filière signe ce diplôme');
      }
      const apres = StatutDiplome.SIGNE_DEPARTEMENT;
      await this.mettreAJour(tx, id, dto.version, {
        statut: apres,
        signeDepartementLe: new Date(),
        signeDepartementParId: user.id,
      });
      await this.tracer(tx, actuel, ActionDiplome.SIGNATURE_DEPARTEMENT, apres, user.id, null);
      const direction = await this.comptesActifs(tx, this.config.diplomeRolesSignatureDirection, user.id);
      await this.notifierComptes(
        tx,
        direction,
        id,
        'Diplôme à signer',
        `Diplôme signé par le chef de département, en attente de votre signature : ${actuel.intitule}.`,
        user.id,
      );
    }, OPTIONS_TX);
    return this.detailInterne(id);
  }

  /**
   * Seconde signature (direction) : le document numéroté est demandé dans la
   * même transaction, avec les deux signatures dans ses données.
   */
  async signerDirection(id: string, dto: VersionDto, user: Appelant): Promise<DiplomeDetailDto> {
    await this.verifierRegistre();
    await this.prisma.$transaction(async (tx) => {
      const actuel = await this.charger(
        tx,
        id,
        dto.version,
        [StatutDiplome.SIGNE_DEPARTEMENT],
        'signé par la direction',
      );
      if (actuel.signeDepartementParId === user.id) {
        throw new ForbiddenException(
          'Les deux signatures du diplôme sont celles de deux personnes distinctes',
        );
      }
      const maintenant = new Date();
      const signataires = await tx.utilisateur.findMany({
        where: { id: { in: [actuel.signeDepartementParId as string, user.id] } },
        select: { id: true, nom: true, prenom: true },
      });
      const signataire = (compteId: string, le: Date) => {
        const compte = signataires.find((s) => s.id === compteId);
        return { nom: compte?.nom ?? null, prenom: compte?.prenom ?? null, date: dateIso(le) };
      };
      const document = await this.documents.demander(tx, {
        registre: REGISTRE_DIPLOMES,
        modele: MODELE_DIPLOME,
        entity: ENTITE_DIPLOME,
        entityId: id,
        donnees: {
          ...(actuel.donnees as Record<string, unknown>),
          diplomeId: id,
          empreinte: actuel.empreinte,
          signatures: {
            departement: signataire(
              actuel.signeDepartementParId as string,
              actuel.signeDepartementLe as Date,
            ),
            direction: signataire(user.id, maintenant),
          },
        },
        demandeurId: user.id,
      });
      const apres = StatutDiplome.SIGNE_DIRECTION;
      await this.mettreAJour(tx, id, dto.version, {
        statut: apres,
        signeDirectionLe: maintenant,
        signeDirectionParId: user.id,
        documentId: document.id,
      });
      await this.tracer(tx, actuel, ActionDiplome.SIGNATURE_DIRECTION, apres, user.id, null, {
        documentId: document.id,
        numero: document.numero,
      });
      await this.notifierComptes(
        tx,
        [actuel.etudiant.userId, actuel.elaboreParId],
        id,
        'Diplôme signé',
        `Diplôme signé par la direction (${document.numero}) : ${actuel.intitule}. Il sera remis par la Scolarité.`,
        user.id,
      );
    }, OPTIONS_TX);
    return this.detailInterne(id);
  }

  // ── Rejet, délivrance et annulation ──────────────────────────────────────

  /**
   * Rejet motivé avant la signature de la direction : la Scolarité (diplôme
   * élaboré ou signé par le département), le chef du département (avant sa
   * signature) ou la direction (avant la sienne).
   */
  async rejeter(id: string, dto: RejetDto, user: Appelant): Promise<DiplomeDetailDto> {
    const departementDirige = user.roles.includes(ROLE_SIGNATURE_DEPARTEMENT)
      ? await this.departementDirige(user)
      : null;
    await this.prisma.$transaction(async (tx) => {
      const actuel = await this.charger(
        tx,
        id,
        dto.version,
        [StatutDiplome.ELABORE, StatutDiplome.SIGNE_DEPARTEMENT],
        'rejeté',
      );
      const autorise =
        this.aUnRole(user, this.config.diplomeRolesElaboration) ||
        (actuel.statut === StatutDiplome.ELABORE && departementDirige === actuel.departementId) ||
        (actuel.statut === StatutDiplome.SIGNE_DEPARTEMENT &&
          this.aUnRole(user, this.config.diplomeRolesSignatureDirection));
      if (!autorise) {
        throw new ForbiddenException('Seuls la Scolarité et le signataire attendu rejettent ce diplôme');
      }
      const apres = StatutDiplome.REJETE;
      await this.mettreAJour(tx, id, dto.version, {
        statut: apres,
        rejeteLe: new Date(),
        motifRejet: dto.motif,
        cleEnVigueur: null,
      });
      await this.tracer(tx, actuel, ActionDiplome.REJET, apres, user.id, dto.motif);
      await this.notifierComptes(
        tx,
        [actuel.elaboreParId],
        id,
        'Diplôme rejeté',
        `Diplôme rejeté (${actuel.intitule}). Motif : ${dto.motif}`,
        user.id,
      );
    }, OPTIONS_TX);
    return this.detailInterne(id);
  }

  /** Délivrance par la Scolarité, une fois le PDF archivé. */
  async delivrer(id: string, dto: DelivranceDto, user: Appelant): Promise<DiplomeDetailDto> {
    await this.prisma.$transaction(async (tx) => {
      const actuel = await this.charger(tx, id, dto.version, [StatutDiplome.SIGNE_DIRECTION], 'délivré');
      if (actuel.document?.statut !== StatutDocumentGenere.GENERE) {
        throw new ConflictException(
          `Le PDF du diplôme ${actuel.document?.numero ?? ''} n'est pas archivé (statut ${actuel.document?.statut ?? 'absent'})`,
        );
      }
      if (actuel.document.revoqueLe) {
        throw new ConflictException(
          `Le document du diplôme ${actuel.document.numero} est révoqué : l'annuler et élaborer un nouveau diplôme`,
        );
      }
      const apres = StatutDiplome.DELIVRE;
      await this.mettreAJour(tx, id, dto.version, {
        statut: apres,
        delivreLe: new Date(),
        remisA: dto.remisA,
      });
      await this.tracer(tx, actuel, ActionDiplome.DELIVRANCE, apres, user.id, `Remis à : ${dto.remisA}`, {
        numero: actuel.document.numero,
      });
      await this.notifierComptes(
        tx,
        [actuel.etudiant.userId],
        id,
        'Diplôme délivré',
        `Votre diplôme ${actuel.document.numero} a été délivré.`,
        user.id,
      );
    }, OPTIONS_TX);
    return this.detailInterne(id);
  }

  /**
   * Annulation motivée d'un diplôme signé par la direction, délivré ou non :
   * document révoqué dans la même transaction, clé en vigueur libérée. Les
   * signataires sont informés : leur signature ne produit plus d'effet.
   */
  async annuler(id: string, dto: AnnulationDto, user: Appelant): Promise<DiplomeDetailDto> {
    await this.prisma.$transaction(async (tx) => {
      const actuel = await this.charger(
        tx,
        id,
        dto.version,
        [StatutDiplome.SIGNE_DIRECTION, StatutDiplome.DELIVRE],
        'annulé',
      );
      if (!actuel.document) throw new ConflictException('Diplôme signé sans document numéroté');
      const { id: documentId, numero } = actuel.document;
      const apres = StatutDiplome.ANNULE;
      await this.mettreAJour(tx, id, dto.version, {
        statut: apres,
        annuleLe: new Date(),
        motifAnnulation: dto.motif,
        cleEnVigueur: null,
      });
      // Sans effet si le document était déjà révoqué : la première révocation fait foi.
      await this.documents.revoquer(tx, {
        documentId,
        motif: `Annulation : ${dto.motif}`,
        acteurId: user.id,
      });
      await this.tracer(tx, actuel, ActionDiplome.ANNULATION, apres, user.id, dto.motif, {
        documentId,
        numero,
      });
      const informes = [
        actuel.etudiant.userId,
        actuel.elaboreParId,
        actuel.signeDepartementParId,
        actuel.signeDirectionParId,
      ].filter((compte): compte is string => compte !== null);
      await this.notifierComptes(
        tx,
        [...new Set(informes)],
        id,
        'Diplôme annulé',
        `Le diplôme ${numero} (${actuel.intitule}) est annulé et n'est plus valide. Motif : ${dto.motif}`,
        user.id,
      );
    }, OPTIONS_TX);
    return this.detailInterne(id);
  }

  // ── Lecture ──────────────────────────────────────────────────────────────

  /** Liste : tous les diplômes pour les rôles de lecture, son département pour un chef de département. */
  async lister(query: ListDiplomesQueryDto, user: Appelant): Promise<PaginatedDiplomesResponseDto> {
    const where: Prisma.DiplomeWhereInput = {
      statut: query.statut,
      departementId: query.departementId,
      etudiantId: query.etudiantId,
    };
    if (!this.lecteurGlobal(user)) {
      const departement = await this.departementDirige(user);
      if (!departement) return { data: [], meta: metaPagination(0, query.page, query.limit) };
      where.AND = [{ departementId: departement }];
    }
    return this.page(where, query);
  }

  async miens(query: MesDiplomesQueryDto, user: Appelant): Promise<PaginatedDiplomesResponseDto> {
    const etudiant = await this.prisma.etudiant.findUnique({
      where: { userId: user.id },
      select: { id: true },
    });
    if (!etudiant) throw new NotFoundException('Aucune fiche étudiant pour ce compte');
    return this.page({ etudiantId: etudiant.id, statut: query.statut }, query);
  }

  /** Détail : rôles de lecture, chef du département, étudiant titulaire ; 404 sinon. */
  async detail(id: string, user: Appelant): Promise<DiplomeDetailDto> {
    const ligne = await this.prisma.diplome.findUnique({ where: { id }, select: SELECT_DETAIL });
    if (!ligne) throw new NotFoundException(MESSAGE_INTROUVABLE);
    if (!this.lecteurGlobal(user) && ligne.etudiant.userId !== user.id) {
      const departement = user.roles.includes(ROLE_SIGNATURE_DEPARTEMENT)
        ? await this.departementDirige(user)
        : null;
      if (departement !== ligne.departementId) throw new NotFoundException(MESSAGE_INTROUVABLE);
    }
    return this.versDetail(ligne);
  }

  /** PDF du diplôme : rôles de lecture, et le titulaire une fois délivré. */
  async peutLireDocument(utilisateur: Appelant, document: DocumentPourLecture): Promise<boolean> {
    if (document.entity !== ENTITE_DIPLOME || !document.entityId) return false;
    if (this.lecteurGlobal(utilisateur)) return true;
    if (!utilisateur.roles.includes('ETUDIANT')) return false;
    const diplome = await this.prisma.diplome.findUnique({
      where: { id: document.entityId },
      select: { statut: true, documentId: true, etudiant: { select: { userId: true } } },
    });
    return (
      diplome?.documentId === document.id &&
      diplome.statut === StatutDiplome.DELIVRE &&
      diplome.etudiant.userId === utilisateur.id
    );
  }

  // ── Outils ───────────────────────────────────────────────────────────────

  private lecteurGlobal(user: Pick<AuthenticatedUser, 'roles'>): boolean {
    return (
      this.aUnRole(user, this.config.diplomeRolesLecture) ||
      this.aUnRole(user, this.config.diplomeRolesElaboration) ||
      this.aUnRole(user, this.config.diplomeRolesSignatureDirection) ||
      this.aUnRole(user, this.config.diplomeRolesAnnulation)
    );
  }

  private aUnRole(user: Pick<AuthenticatedUser, 'roles'>, roles: readonly string[]): boolean {
    return user.roles.some((role) => roles.includes(role));
  }

  /** Département dirigé par le compte (rôle CHEF_DEPARTEMENT, fiche active), ou null. */
  private async departementDirige(user: Appelant): Promise<string | null> {
    if (!user.roles.includes(ROLE_SIGNATURE_DEPARTEMENT)) return null;
    const fiche = await this.prisma.personnel.findUnique({
      where: { userId: user.id },
      select: { actif: true, departementDirige: { select: { id: true } } },
    });
    return fiche?.actif ? (fiche.departementDirige?.id ?? null) : null;
  }

  private async chefsDuDepartement(tx: Tx, departementId: string): Promise<string[]> {
    const comptes = await tx.utilisateur.findMany({
      where: {
        estActif: true,
        roles: { some: { role: { nomRole: ROLE_SIGNATURE_DEPARTEMENT } } },
        personnel: { actif: true, departementDirige: { id: departementId } },
      },
      select: { id: true },
    });
    return comptes.map((c) => c.id);
  }

  private async comptesActifs(tx: Tx, roles: readonly string[], sauf: string): Promise<string[]> {
    const comptes = await tx.utilisateur.findMany({
      where: {
        estActif: true,
        id: { not: sauf },
        roles: { some: { role: { nomRole: { in: [...roles] } } } },
      },
      select: { id: true },
    });
    return comptes.map((c) => c.id);
  }

  private async verifierRegistre(): Promise<void> {
    const registre = await this.prisma.registreNumerotation.findUnique({
      where: { code: REGISTRE_DIPLOMES },
      select: { actif: true },
    });
    if (!registre?.actif) {
      throw new ConflictException(
        `Le registre de numérotation ${REGISTRE_DIPLOMES} n'existe pas ou est inactif : ` +
          "l'administrateur doit le créer ou le réactiver (Administration, Registres) avant toute signature de la direction.",
      );
    }
  }

  private async tracer(
    tx: Tx,
    avant: Pick<LigneDetail, 'id' | 'statut' | 'empreinte'>,
    action: ActionDiplome,
    apres: StatutDiplome,
    acteurId: string,
    motif: string | null,
    details: Record<string, unknown> = {},
  ): Promise<void> {
    await tx.journalDiplome.create({
      data: { diplomeId: avant.id, action, statutAvant: avant.statut, statutApres: apres, motif, acteurId },
    });
    await this.audit.record(tx, {
      action: 'UPDATE',
      entity: 'Diplome',
      entityId: avant.id,
      actorId: acteurId,
      details: { operation: action, de: avant.statut, vers: apres, empreinte: avant.empreinte, ...details },
    });
  }

  private async notifierComptes(
    tx: Tx,
    destinataires: string[],
    id: string,
    titre: string,
    message: string,
    acteurId: string,
  ): Promise<void> {
    const ids = destinataires.filter((d) => d !== acteurId);
    if (ids.length === 0) return;
    await this.notifications.notifier(
      tx,
      {
        destinataireIds: ids,
        categorie: CategorieNotification.INSCRIPTION,
        titre,
        message,
        lien: `/diplomes/${id}`,
        entity: 'Diplome',
        entityId: id,
      },
      acteurId,
    );
  }

  private async page(
    where: Prisma.DiplomeWhereInput,
    query: { page: number; limit: number },
  ): Promise<PaginatedDiplomesResponseDto> {
    const { page, limit } = query;
    const [lignes, total] = await Promise.all([
      this.prisma.diplome.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
        select: SELECT_RESUME,
      }),
      this.prisma.diplome.count({ where }),
    ]);
    return { data: lignes.map((l) => this.versDto(l)), meta: metaPagination(total, page, limit) };
  }

  private async detailInterne(id: string): Promise<DiplomeDetailDto> {
    const ligne = await this.prisma.diplome.findUnique({ where: { id }, select: SELECT_DETAIL });
    if (!ligne) throw new NotFoundException(MESSAGE_INTROUVABLE);
    return this.versDetail(ligne);
  }

  private async charger(
    tx: Tx,
    id: string,
    version: number,
    statuts: readonly StatutDiplome[],
    action: string,
  ): Promise<LigneDetail> {
    const ligne = await tx.diplome.findUnique({ where: { id }, select: SELECT_DETAIL });
    if (!ligne) throw new NotFoundException(MESSAGE_INTROUVABLE);
    if (ligne.version !== version) throw new ConflictException(MESSAGE_CONCURRENCE);
    if (!statuts.includes(ligne.statut)) {
      throw new ConflictException(`Le diplôme ne peut pas être ${action} (statut ${ligne.statut})`);
    }
    return ligne;
  }

  private async mettreAJour(
    tx: Tx,
    id: string,
    version: number,
    data: Prisma.DiplomeUncheckedUpdateManyInput,
  ): Promise<void> {
    const { count } = await tx.diplome.updateMany({
      where: { id, version },
      data: { ...data, version: { increment: 1 } },
    });
    if (count === 0) throw new ConflictException(MESSAGE_CONCURRENCE);
  }

  private versDto(l: LigneResume): DiplomeDto {
    return {
      id: l.id,
      etudiant: {
        id: l.etudiant.id,
        matricule: l.etudiant.matriculeUnique,
        nom: l.etudiant.utilisateur.nom,
        prenom: l.etudiant.utilisateur.prenom,
      },
      anneeId: l.anneeId,
      anneeLibelle: l.annee.libelle,
      departementId: l.departementId,
      intitule: l.intitule,
      mention: l.mention,
      statut: l.statut,
      signatureDepartement:
        l.signeDepartementLe && l.signeDepartementParId
          ? { le: l.signeDepartementLe, parId: l.signeDepartementParId }
          : null,
      signatureDirection:
        l.signeDirectionLe && l.signeDirectionParId
          ? { le: l.signeDirectionLe, parId: l.signeDirectionParId }
          : null,
      document: l.document,
      version: l.version,
      createdAt: l.createdAt,
    };
  }

  private versDetail(l: LigneDetail): DiplomeDetailDto {
    return {
      ...this.versDto(l),
      donnees: l.donnees as unknown as DonneesDiplomeDto,
      empreinte: l.empreinte,
      elaboreParId: l.elaboreParId,
      delivreLe: l.delivreLe,
      remisA: l.remisA,
      rejeteLe: l.rejeteLe,
      motifRejet: l.motifRejet,
      annuleLe: l.annuleLe,
      motifAnnulation: l.motifAnnulation,
      journal: l.journal,
    };
  }
}
