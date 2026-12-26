import {
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  type OnModuleInit,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  ActionDemandeDocument,
  CategorieNotification,
  Prisma,
  StatutDemandeDocument,
  StatutDocumentGenere,
  TypeDocumentOfficiel,
} from '@prisma/client';
import { metaPagination } from '../../academic/academic.helpers';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { AuditService } from '../../common/audit/audit.service';
import { PrismaService } from '../../database/prisma/prisma.service';
import { DocumentsService, type DocumentPourLecture } from '../../documents/documents.service';
import { NotificationsService } from '../../notifications/notifications.service';
import { RelevesNotesService } from '../../pedagogie/releves-notes/releves-notes.service';
import { RegularityService } from '../regularity/regularity.service';
import { CONFIG_DOCUMENTS_OFFICIELS, type ConfigDocumentsOfficiels } from './documents-officiels.config';
import type {
  AnnulationDto,
  ConformiteDemandeDocumentDto,
  ContenuDemandeDocumentDto,
  CreerDemandeDocumentDto,
  DelivranceDto,
  DemandeDocumentDetailDto,
  DemandeDocumentDto,
  ListDemandesDocumentsQueryDto,
  MesDemandesDocumentsQueryDto,
  PaginatedDemandesDocumentsResponseDto,
  PaiementDemandeDocumentDto,
  RejetDto,
  VersionDemandeDocumentDto,
} from './dto/demandes-documents.dto';
import {
  dateIso,
  ENTITE_DEMANDE_DOCUMENT,
  LIBELLES_TYPES,
  MODELE_ATTESTATION,
  MODELE_CERTIFICAT_SCOLARITE,
  PRODUCTION,
} from './types-documents';

type Appelant = Pick<AuthenticatedUser, 'id' | 'roles'>;
type Tx = Prisma.TransactionClient;

/** Même délais que les autres transactions à verrou (B-06, S-09). */
const OPTIONS_TX = { timeout: 10_000, maxWait: 5_000 };
const MESSAGE_INTROUVABLE = 'Demande de document introuvable';
const MESSAGE_CONCURRENCE = 'La demande a été modifiée entre-temps : relire avant d’agir';
/** Demandes non terminées (ni délivrées, ni rejetées, ni annulées). */
export const STATUTS_EN_COURS: StatutDemandeDocument[] = [
  StatutDemandeDocument.DEPOSEE,
  StatutDemandeDocument.CONFORME,
  StatutDemandeDocument.PAIEMENT_CONSTATE,
];

const SELECT_ETUDIANT = {
  id: true,
  userId: true,
  matriculeUnique: true,
  utilisateur: { select: { nom: true, prenom: true } },
} satisfies Prisma.EtudiantSelect;

const SELECT_RESUME = {
  id: true,
  type: true,
  anneeId: true,
  statut: true,
  payante: true,
  deposeParId: true,
  delivreLe: true,
  version: true,
  createdAt: true,
  etudiant: { select: SELECT_ETUDIANT },
  annee: { select: { libelle: true } },
  document: { select: { id: true, numero: true, statut: true, fichierId: true, revoqueLe: true } },
} satisfies Prisma.DemandeDocumentSelect;

const SELECT_DETAIL = {
  ...SELECT_RESUME,
  motifDemande: true,
  complement: true,
  conformeLe: true,
  paiementReference: true,
  paiementDate: true,
  paiementMontant: true,
  paiementConstateLe: true,
  documentId: true,
  genereLe: true,
  remisA: true,
  rejeteLe: true,
  motifRejet: true,
  annuleeLe: true,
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
} satisfies Prisma.DemandeDocumentSelect;

type LigneResume = Prisma.DemandeDocumentGetPayload<{ select: typeof SELECT_RESUME }>;
type LigneDetail = Prisma.DemandeDocumentGetPayload<{ select: typeof SELECT_DETAIL }>;
type EtudiantCible = Prisma.EtudiantGetPayload<{ select: typeof SELECT_ETUDIANT }>;

/**
 * Demandes de documents officiels (chantier S-05) : attestations, certificat
 * de scolarité, relevé de notes en extrait annuel.
 *
 * - Dépôt par l'étudiant pour lui-même (`/mes-demandes`, plafond de demandes
 *   en cours) ou par la Scolarité pour un étudiant désigné par son matricule,
 *   pour une année où l'étudiant est inscrit.
 * - Instruction par la Scolarité, dans l'ordre : conformité (mention
 *   complémentaire éventuelle) → paiement constaté si le type est payant
 *   (référence de reçu unique parmi les demandes en vigueur, aucun montant
 *   fixé) → génération → délivrance (à qui, par qui, quand). Rejet motivé à
 *   toute étape antérieure à la génération : un document numéroté n'est
 *   jamais abandonné en silence.
 * - Génération par le socle B-06 (numéro contrôlé, `DocumentGenere`, PDF par
 *   le worker) ; le relevé est demandé à N-08, qui applique ses propres
 *   conditions (résultats complets et clôturés, régularité). Régularité
 *   exigée pour les types configurés (CLAUDE.md : relevés et certificats).
 * - Délivrance seulement quand le PDF est archivé (`GENERE`). L'étudiant lit
 *   le PDF d'une demande délivrée ; la Scolarité, tous.
 * - Verrou optimiste (`version`), journal de la demande, audit et
 *   notifications dans la même transaction. Ni l'usage déclaré ni le motif
 *   ne sont copiés dans l'audit.
 */
@Injectable()
export class DemandesDocumentsService implements OnModuleInit {
  private readonly logger = new Logger(DemandesDocumentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly documents: DocumentsService,
    private readonly regularite: RegularityService,
    private readonly releves: RelevesNotesService,
    @Inject(CONFIG_DOCUMENTS_OFFICIELS) private readonly config: ConfigDocumentsOfficiels,
  ) {}

  onModuleInit(): void {
    for (const modele of [MODELE_ATTESTATION, MODELE_CERTIFICAT_SCOLARITE]) {
      this.documents.enregistrerRegleLecture(modele, (utilisateur, document) =>
        this.peutLireDocument(utilisateur, document),
      );
    }
  }

  rolesInstruction(): readonly string[] {
    return this.config.rolesInstruction;
  }

  rolesLecture(): readonly string[] {
    return this.config.rolesLecture;
  }

  // ── Dépôt ────────────────────────────────────────────────────────────────

  /** Demande déposée par la Scolarité ; l'étudiant en est notifié. */
  async creer(dto: CreerDemandeDocumentDto, user: Appelant): Promise<DemandeDocumentDetailDto> {
    const etudiant = await this.prisma.etudiant.findUnique({
      where: { matriculeUnique: dto.matricule },
      select: SELECT_ETUDIANT,
    });
    if (!etudiant) throw new NotFoundException('Étudiant introuvable pour ce matricule');
    await this.verifierInscription(etudiant.id, dto.anneeId);
    const id = await this.prisma.$transaction(async (tx) => {
      const cree = await this.enregistrer(tx, etudiant, dto, user, 'SCOLARITE');
      await this.notifierEtudiant(
        tx,
        etudiant.userId,
        cree,
        `${LIBELLES_TYPES[dto.type]} demandé(e)`,
        `La Scolarité a enregistré une demande de document : ${LIBELLES_TYPES[dto.type]}.`,
        user.id,
      );
      return cree;
    }, OPTIONS_TX);
    return this.detailInterne(id);
  }

  /** Demande déposée par l'étudiant connecté, pour lui-même ; la Scolarité est notifiée. */
  async creerPourMoi(dto: ContenuDemandeDocumentDto, user: Appelant): Promise<DemandeDocumentDetailDto> {
    const etudiant = await this.prisma.etudiant.findUnique({
      where: { userId: user.id },
      select: SELECT_ETUDIANT,
    });
    if (!etudiant) throw new NotFoundException('Aucune fiche étudiant pour ce compte');
    await this.verifierInscription(etudiant.id, dto.anneeId);
    const id = await this.prisma.$transaction(async (tx) => {
      // Sérialise les dépôts d'un même étudiant : le plafond tient sous concurrence.
      await tx.$queryRaw`SELECT id FROM "Etudiant" WHERE id = ${etudiant.id} FOR UPDATE`;
      const enCours = await tx.demandeDocument.count({
        where: { etudiantId: etudiant.id, deposeParId: user.id, statut: { in: STATUTS_EN_COURS } },
      });
      if (enCours >= this.config.maxEnCoursEtudiant) {
        throw new UnprocessableEntityException(
          `Vous avez déjà ${enCours} demande(s) en cours (maximum ${this.config.maxEnCoursEtudiant}) : attendre leur traitement`,
        );
      }
      const cree = await this.enregistrer(tx, etudiant, dto, user, 'ETUDIANT');
      await this.notifierInstructeurs(tx, cree, dto.type, etudiant, user.id);
      return cree;
    }, OPTIONS_TX);
    return this.detailInterne(id);
  }

  // ── Instruction ──────────────────────────────────────────────────────────

  /** Contrôle de conformité par la Scolarité (mention complémentaire facultative). */
  async constaterConformite(
    id: string,
    dto: ConformiteDemandeDocumentDto,
    user: Appelant,
  ): Promise<DemandeDocumentDetailDto> {
    await this.prisma.$transaction(async (tx) => {
      const actuel = await this.charger(
        tx,
        id,
        dto.version,
        [StatutDemandeDocument.DEPOSEE],
        'déclarée conforme',
      );
      const apres = StatutDemandeDocument.CONFORME;
      await this.mettreAJour(tx, id, dto.version, {
        statut: apres,
        conformeLe: new Date(),
        complement: dto.complement ?? null,
      });
      await this.tracer(tx, actuel, ActionDemandeDocument.CONFORMITE, apres, user.id, null, {
        complement: dto.complement !== undefined,
      });
      await this.notifierEtudiant(
        tx,
        actuel.etudiant.userId,
        id,
        `Demande conforme : ${LIBELLES_TYPES[actuel.type]}`,
        actuel.payante
          ? `Votre demande (${LIBELLES_TYPES[actuel.type]}) est conforme. Présentez le reçu de paiement à la Scolarité.`
          : `Votre demande (${LIBELLES_TYPES[actuel.type]}) est conforme ; le document va être édité.`,
        user.id,
      );
    }, OPTIONS_TX);
    return this.detailInterne(id);
  }

  /**
   * Paiement constaté sur une demande conforme d'un type payant : référence
   * du reçu, date, montant s'il figure. Un reçu ne paie qu'une demande en
   * vigueur ; aucun montant n'est imposé.
   */
  async constaterPaiement(
    id: string,
    dto: PaiementDemandeDocumentDto,
    user: Appelant,
  ): Promise<DemandeDocumentDetailDto> {
    try {
      await this.prisma.$transaction(async (tx) => {
        const actuel = await this.charger(tx, id, dto.version, [StatutDemandeDocument.CONFORME], 'payée');
        if (!actuel.payante) {
          throw new ConflictException(
            `Le type ${actuel.type} n'est pas payant : aucun paiement à constater, générer le document`,
          );
        }
        await this.verifierRecuLibre(tx, dto.referenceRecu);
        const apres = StatutDemandeDocument.PAIEMENT_CONSTATE;
        await this.mettreAJour(tx, id, dto.version, {
          statut: apres,
          paiementReference: dto.referenceRecu,
          paiementReferenceEnVigueur: dto.referenceRecu,
          paiementDate: new Date(`${dto.datePaiement}T00:00:00.000Z`),
          paiementMontant: dto.montant ?? null,
          paiementConstateLe: new Date(),
        });
        await this.tracer(tx, actuel, ActionDemandeDocument.PAIEMENT, apres, user.id, null, {
          referenceRecu: dto.referenceRecu,
        });
      }, OPTIONS_TX);
    } catch (erreur) {
      if (erreur instanceof Prisma.PrismaClientKnownRequestError && erreur.code === 'P2002') {
        throw new ConflictException('Ce reçu est déjà rattaché à une autre demande en vigueur');
      }
      throw erreur;
    }
    return this.detailInterne(id);
  }

  /**
   * Génération du document numéroté (B-06) d'une demande prête : conforme
   * pour un type gratuit, paiement constaté pour un type payant. Étudiant
   * régulier exigé pour les types configurés, matricule ISSEG toujours.
   * Le relevé est demandé à N-08 (hors de la transaction de la demande :
   * N-08 a la sienne, et un relevé de résultats identiques est réutilisé
   * sans nouveau numéro, ce qui rend la reprise sans effet de bord).
   * Un document révoqué avant sa délivrance se régénère, avec un nouveau numéro.
   */
  async generer(
    id: string,
    dto: VersionDemandeDocumentDto,
    user: Appelant,
  ): Promise<DemandeDocumentDetailDto> {
    const demande = await this.prisma.demandeDocument.findUnique({ where: { id }, select: SELECT_DETAIL });
    if (!demande) throw new NotFoundException(MESSAGE_INTROUVABLE);
    this.verifierPrete(demande, dto.version);
    const matricule = demande.etudiant.matriculeUnique;
    if (!matricule) {
      throw new ConflictException(
        "L'étudiant n'a pas de matricule ISSEG : la Scolarité doit l'attribuer avant tout document officiel.",
      );
    }
    if (this.config.typesRegularite.includes(demande.type)) {
      const regularite = await this.regularite.checkRegularity(matricule);
      if (!regularite.isRegular) {
        throw new ConflictException(
          "Document refusé : l'étudiant n'est pas régulier" +
            (regularite.reason ? ` (${regularite.reason})` : '.'),
        );
      }
    }

    const production = PRODUCTION[demande.type];
    const releveId =
      production.par === 'RELEVES_NOTES'
        ? (await this.releves.demanderPourEtudiant(demande.etudiant.id, demande.anneeId, user)).documentId
        : null;
    if (production.par === 'SOCLE') await this.verifierRegistre(production.registre);

    await this.prisma.$transaction(async (tx) => {
      const actuel = await this.charger(tx, id, dto.version, STATUTS_EN_COURS, 'générée');
      this.verifierPrete(actuel, dto.version);
      let documentId: string;
      if (production.par === 'SOCLE') {
        const donnees = await this.donneesDocument(tx, actuel);
        const document = await this.documents.demander(tx, {
          registre: production.registre,
          modele: production.modele,
          entity: ENTITE_DEMANDE_DOCUMENT,
          entityId: id,
          donnees,
          demandeurId: user.id,
        });
        documentId = document.id;
      } else {
        documentId = releveId as string;
      }
      const { count } = await tx.demandeDocument.updateMany({
        where: { id, version: dto.version, documentId: actuel.documentId },
        data: { documentId, genereLe: new Date(), version: { increment: 1 } },
      });
      if (count === 0) throw new ConflictException(MESSAGE_CONCURRENCE);
      await this.tracer(tx, actuel, ActionDemandeDocument.GENERATION, actuel.statut, user.id, null, {
        documentId,
      });
      await this.notifierEtudiant(
        tx,
        actuel.etudiant.userId,
        id,
        `Document en édition : ${LIBELLES_TYPES[actuel.type]}`,
        `Votre document (${LIBELLES_TYPES[actuel.type]}) est en cours d'édition ; la Scolarité vous le remettra.`,
        user.id,
      );
    }, OPTIONS_TX);
    this.logger.log(`Document de la demande ${id} demandé par ${user.id}`);
    return this.detailInterne(id);
  }

  /** Délivrance tracée (à qui, par qui, quand) d'un document dont le PDF est archivé. */
  async delivrer(id: string, dto: DelivranceDto, user: Appelant): Promise<DemandeDocumentDetailDto> {
    await this.prisma.$transaction(async (tx) => {
      const actuel = await this.charger(
        tx,
        id,
        dto.version,
        [StatutDemandeDocument.CONFORME, StatutDemandeDocument.PAIEMENT_CONSTATE],
        'délivrée',
      );
      if (!actuel.document) {
        throw new ConflictException('Le document n’a pas encore été généré : générer avant de délivrer');
      }
      if (actuel.document.statut !== StatutDocumentGenere.GENERE) {
        throw new ConflictException(
          `Le PDF du document ${actuel.document.numero} n'est pas archivé (statut ${actuel.document.statut})`,
        );
      }
      if (actuel.document.revoqueLe) {
        throw new ConflictException(
          `Le document ${actuel.document.numero} est révoqué : le générer à nouveau avant de délivrer`,
        );
      }
      const apres = StatutDemandeDocument.DELIVREE;
      await this.mettreAJour(tx, id, dto.version, {
        statut: apres,
        delivreLe: new Date(),
        remisA: dto.remisA,
      });
      await this.tracer(
        tx,
        actuel,
        ActionDemandeDocument.DELIVRANCE,
        apres,
        user.id,
        `Remis à : ${dto.remisA}`,
        {
          documentId: actuel.document.id,
          numero: actuel.document.numero,
        },
      );
      await this.notifierEtudiant(
        tx,
        actuel.etudiant.userId,
        id,
        `Document délivré : ${LIBELLES_TYPES[actuel.type]}`,
        `Votre document ${actuel.document.numero} (${LIBELLES_TYPES[actuel.type]}) a été délivré.`,
        user.id,
      );
    }, OPTIONS_TX);
    return this.detailInterne(id);
  }

  /** Rejet motivé d'une demande en cours, avant la génération de son document. */
  async rejeter(id: string, dto: RejetDto, user: Appelant): Promise<DemandeDocumentDetailDto> {
    await this.prisma.$transaction(async (tx) => {
      const actuel = await this.charger(tx, id, dto.version, STATUTS_EN_COURS, 'rejetée');
      if (actuel.documentId) {
        throw new ConflictException(
          'Le document de cette demande est déjà numéroté : il ne peut plus être rejeté, seulement délivré ou annulé',
        );
      }
      const apres = StatutDemandeDocument.REJETEE;
      await this.mettreAJour(tx, id, dto.version, {
        statut: apres,
        rejeteLe: new Date(),
        motifRejet: dto.motif,
        paiementReferenceEnVigueur: null,
      });
      await this.tracer(tx, actuel, ActionDemandeDocument.REJET, apres, user.id, dto.motif, {});
      await this.notifierEtudiant(
        tx,
        actuel.etudiant.userId,
        id,
        `Demande rejetée : ${LIBELLES_TYPES[actuel.type]}`,
        `Votre demande (${LIBELLES_TYPES[actuel.type]}) a été rejetée. Motif : ${dto.motif}`,
        user.id,
      );
    }, OPTIONS_TX);
    return this.detailInterne(id);
  }

  /**
   * Annulation motivée d'une demande dont le document est numéroté, délivré ou
   * non : le document est révoqué (B-06c) dans la même transaction et le reçu
   * libéré, pour une nouvelle demande sans second paiement (hypothèse V1).
   * La trace de la délivrance est conservée.
   *
   * Un relevé appartient à N-08 et peut servir plusieurs demandes : l'annuler
   * ici invaliderait les autres. Il est remplacé après correction des notes,
   * ou révoqué par `ADMIN` ; la demande n'est annulable qu'ensuite.
   */
  async annuler(id: string, dto: AnnulationDto, user: Appelant): Promise<DemandeDocumentDetailDto> {
    await this.prisma.$transaction(async (tx) => {
      const actuel = await this.charger(
        tx,
        id,
        dto.version,
        [
          StatutDemandeDocument.CONFORME,
          StatutDemandeDocument.PAIEMENT_CONSTATE,
          StatutDemandeDocument.DELIVREE,
        ],
        'annulée',
      );
      if (!actuel.document) {
        throw new ConflictException('Aucun document numéroté : la demande se rejette, elle ne s’annule pas');
      }
      if (PRODUCTION[actuel.type].par === 'RELEVES_NOTES' && !actuel.document.revoqueLe) {
        throw new ConflictException(
          `Le relevé ${actuel.document.numero} peut servir à d'autres demandes : il est remplacé par un ` +
            "nouveau relevé après correction des notes, ou révoqué par l'administrateur, avant l'annulation",
        );
      }
      const apres = StatutDemandeDocument.ANNULEE;
      await this.mettreAJour(tx, id, dto.version, {
        statut: apres,
        annuleeLe: new Date(),
        motifAnnulation: dto.motif,
        paiementReferenceEnVigueur: null,
      });
      // Sans effet si le document était déjà révoqué : la première révocation fait foi.
      await this.documents.revoquer(tx, {
        documentId: actuel.document.id,
        motif: `Annulation : ${dto.motif}`,
        acteurId: user.id,
      });
      await this.tracer(tx, actuel, ActionDemandeDocument.ANNULATION, apres, user.id, dto.motif, {
        documentId: actuel.document.id,
        numero: actuel.document.numero,
      });
      await this.notifierEtudiant(
        tx,
        actuel.etudiant.userId,
        id,
        `Document annulé : ${LIBELLES_TYPES[actuel.type]}`,
        `Le document ${actuel.document.numero} (${LIBELLES_TYPES[actuel.type]}) est annulé et n'est plus ` +
          `valide. Motif : ${dto.motif}`,
        user.id,
      );
    }, OPTIONS_TX);
    this.logger.log(`Demande de document ${id} annulée par ${user.id}`);
    return this.detailInterne(id);
  }

  // ── Lecture ──────────────────────────────────────────────────────────────

  async lister(query: ListDemandesDocumentsQueryDto): Promise<PaginatedDemandesDocumentsResponseDto> {
    const where: Prisma.DemandeDocumentWhereInput = {
      statut: query.statut,
      type: query.type,
      etudiantId: query.etudiantId,
    };
    if (query.q) {
      const contient = { contains: query.q, mode: 'insensitive' as const };
      where.etudiant = {
        OR: [
          { matriculeUnique: contient },
          { utilisateur: { nom: contient } },
          { utilisateur: { prenom: contient } },
        ],
      };
    }
    return this.page(where, query);
  }

  /** Demandes concernant l'étudiant connecté, qu'il les ait déposées ou non. */
  async miennes(
    query: MesDemandesDocumentsQueryDto,
    user: Appelant,
  ): Promise<PaginatedDemandesDocumentsResponseDto> {
    const etudiant = await this.prisma.etudiant.findUnique({
      where: { userId: user.id },
      select: { id: true },
    });
    if (!etudiant) throw new NotFoundException('Aucune fiche étudiant pour ce compte');
    return this.page({ etudiantId: etudiant.id, statut: query.statut, type: query.type }, query);
  }

  /** Détail : rôles d'instruction ou de lecture, ou l'étudiant concerné ; 404 sinon. */
  async detail(id: string, user: Appelant): Promise<DemandeDocumentDetailDto> {
    const ligne = await this.prisma.demandeDocument.findUnique({ where: { id }, select: SELECT_DETAIL });
    if (!ligne) throw new NotFoundException(MESSAGE_INTROUVABLE);
    if (!this.estAgent(user) && ligne.etudiant.userId !== user.id) {
      throw new NotFoundException(MESSAGE_INTROUVABLE);
    }
    return this.versDetail(ligne);
  }

  // ── Outils ───────────────────────────────────────────────────────────────

  /**
   * Lecture d'une attestation ou d'un certificat (métadonnées et PDF) : les
   * agents de la Scolarité, et l'étudiant une fois le document délivré.
   */
  async peutLireDocument(utilisateur: Appelant, document: DocumentPourLecture): Promise<boolean> {
    if (document.entity !== ENTITE_DEMANDE_DOCUMENT || !document.entityId) return false;
    if (this.estAgent(utilisateur)) return true;
    if (!utilisateur.roles.includes('ETUDIANT')) return false;
    const demande = await this.prisma.demandeDocument.findUnique({
      where: { id: document.entityId },
      select: { statut: true, documentId: true, etudiant: { select: { userId: true } } },
    });
    return (
      demande?.documentId === document.id &&
      demande.statut === StatutDemandeDocument.DELIVREE &&
      demande.etudiant.userId === utilisateur.id
    );
  }

  private estAgent(user: Pick<AuthenticatedUser, 'roles'>): boolean {
    return user.roles.some(
      (role) => this.config.rolesInstruction.includes(role) || this.config.rolesLecture.includes(role),
    );
  }

  private async verifierInscription(etudiantId: string, anneeId: string): Promise<void> {
    const inscription = await this.prisma.inscription.findUnique({
      where: { etudiantId_anneeId: { etudiantId, anneeId } },
      select: { id: true },
    });
    if (!inscription) {
      throw new UnprocessableEntityException("L'étudiant n'a aucune inscription pour l'année demandée");
    }
  }

  /** Prête à générer : conforme (type gratuit) ou payée, sans document en vigueur. */
  private verifierPrete(
    demande: Pick<LigneDetail, 'statut' | 'payante' | 'documentId' | 'document' | 'version'>,
    version: number,
  ): void {
    if (demande.version !== version) throw new ConflictException(MESSAGE_CONCURRENCE);
    if (demande.documentId && !demande.document?.revoqueLe) {
      throw new ConflictException('Le document de cette demande est déjà généré');
    }
    const prete =
      demande.statut === StatutDemandeDocument.PAIEMENT_CONSTATE ||
      (demande.statut === StatutDemandeDocument.CONFORME && !demande.payante);
    if (!prete) {
      throw new ConflictException(
        demande.statut === StatutDemandeDocument.CONFORME
          ? 'Type payant : constater le paiement avant de générer le document'
          : `La demande n'est pas prête à être générée (statut ${demande.statut})`,
      );
    }
  }

  private async verifierRegistre(code: string): Promise<void> {
    const registre = await this.prisma.registreNumerotation.findUnique({
      where: { code },
      select: { actif: true },
    });
    if (!registre?.actif) {
      throw new ConflictException(
        `Le registre de numérotation ${code} n'existe pas ou est inactif : ` +
          "l'administrateur doit le créer ou le réactiver (Administration, Registres) avant toute délivrance.",
      );
    }
  }

  private async verifierRecuLibre(tx: Tx, reference: string): Promise<void> {
    const autre = await tx.demandeDocument.findUnique({
      where: { paiementReferenceEnVigueur: reference },
      select: { id: true },
    });
    if (autre) throw new ConflictException('Ce reçu est déjà rattaché à une autre demande en vigueur');
  }

  /**
   * Données figées du document (contrat avec le worker, modèles
   * `ATTESTATION_V1` et `CERTIFICAT_SCOLARITE_V1`) : identité, inscription de
   * l'année, mention complémentaire de la Scolarité.
   */
  private async donneesDocument(tx: Tx, demande: LigneDetail): Promise<Record<string, unknown>> {
    const inscription = await tx.inscription.findUnique({
      where: { etudiantId_anneeId: { etudiantId: demande.etudiant.id, anneeId: demande.anneeId } },
      select: {
        etudiant: { select: { matriculeUnique: true, ine: true, dateNaissance: true } },
        classe: {
          select: {
            libelle: true,
            niveau: true,
            filiere: { select: { code: true, nom: true, departement: { select: { nom: true } } } },
          },
        },
      },
    });
    if (!inscription) {
      throw new ConflictException("L'étudiant n'a plus d'inscription pour l'année de la demande");
    }
    const { classe } = inscription;
    return {
      type: demande.type,
      libelle: LIBELLES_TYPES[demande.type],
      demandeId: demande.id,
      etudiant: {
        nom: demande.etudiant.utilisateur.nom,
        prenom: demande.etudiant.utilisateur.prenom,
        dateNaissance: dateIso(inscription.etudiant.dateNaissance),
        matricule: inscription.etudiant.matriculeUnique,
        ine: inscription.etudiant.ine,
      },
      anneeUniversitaire: demande.annee.libelle,
      classe: classe.libelle,
      niveau: classe.niveau,
      filiere: { code: classe.filiere.code, nom: classe.filiere.nom },
      departement: classe.filiere.departement?.nom ?? null,
      complement: demande.complement,
      dateEmission: dateIso(new Date()),
    };
  }

  private async enregistrer(
    tx: Tx,
    etudiant: EtudiantCible,
    dto: ContenuDemandeDocumentDto,
    user: Appelant,
    origine: 'ETUDIANT' | 'SCOLARITE',
  ): Promise<string> {
    const statut = StatutDemandeDocument.DEPOSEE;
    const payante = this.config.typesPayants.includes(dto.type);
    const cree = await tx.demandeDocument.create({
      data: {
        etudiantId: etudiant.id,
        type: dto.type,
        anneeId: dto.anneeId,
        motifDemande: dto.motifDemande ?? null,
        payante,
        deposeParId: user.id,
        journal: { create: { action: ActionDemandeDocument.DEPOT, statutApres: statut, acteurId: user.id } },
      },
      select: { id: true },
    });
    // Ni l'usage déclaré ni l'identité dans le journal d'audit.
    await this.audit.record(tx, {
      action: 'CREATE',
      entity: 'DemandeDocument',
      entityId: cree.id,
      actorId: user.id,
      details: { etudiantId: etudiant.id, type: dto.type, anneeId: dto.anneeId, payante, origine },
    });
    return cree.id;
  }

  /** Journal de la demande et audit `UPDATE` de la transition. */
  private async tracer(
    tx: Tx,
    avant: Pick<LigneDetail, 'id' | 'statut' | 'type'>,
    action: ActionDemandeDocument,
    apres: StatutDemandeDocument,
    acteurId: string,
    motif: string | null,
    details: Record<string, unknown>,
  ): Promise<void> {
    await tx.journalDemandeDocument.create({
      data: { demandeId: avant.id, action, statutAvant: avant.statut, statutApres: apres, motif, acteurId },
    });
    await this.audit.record(tx, {
      action: 'UPDATE',
      entity: 'DemandeDocument',
      entityId: avant.id,
      actorId: acteurId,
      details: { operation: action, type: avant.type, de: avant.statut, vers: apres, ...details },
    });
  }

  /** Dépôt par un étudiant : comptes actifs des rôles d'instruction. */
  private async notifierInstructeurs(
    tx: Tx,
    id: string,
    type: TypeDocumentOfficiel,
    etudiant: EtudiantCible,
    acteurId: string,
  ): Promise<void> {
    const comptes = await tx.utilisateur.findMany({
      where: {
        estActif: true,
        id: { not: acteurId },
        roles: { some: { role: { nomRole: { in: [...this.config.rolesInstruction] } } } },
      },
      select: { id: true },
    });
    const { nom, prenom } = etudiant.utilisateur;
    await this.notifications.notifier(
      tx,
      {
        destinataireIds: comptes.map((c) => c.id),
        categorie: CategorieNotification.INSCRIPTION,
        titre: `Nouvelle demande : ${LIBELLES_TYPES[type]}`,
        message: `${LIBELLES_TYPES[type]} demandé(e) par ${prenom} ${nom} (${etudiant.matriculeUnique ?? 'sans matricule'}).`,
        lien: `/scolarite/documents/${id}`,
        entity: 'DemandeDocument',
        entityId: id,
      },
      acteurId,
    );
  }

  private async notifierEtudiant(
    tx: Tx,
    destinataireId: string,
    id: string,
    titre: string,
    message: string,
    acteurId: string,
  ): Promise<void> {
    if (destinataireId === acteurId) return;
    await this.notifications.notifier(
      tx,
      {
        destinataireIds: [destinataireId],
        categorie: CategorieNotification.INSCRIPTION,
        titre,
        message,
        lien: `/etudiant/documents/${id}`,
        entity: 'DemandeDocument',
        entityId: id,
      },
      acteurId,
    );
  }

  private async page(
    where: Prisma.DemandeDocumentWhereInput,
    query: { page: number; limit: number },
  ): Promise<PaginatedDemandesDocumentsResponseDto> {
    const { page, limit } = query;
    const [lignes, total] = await Promise.all([
      this.prisma.demandeDocument.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
        select: SELECT_RESUME,
      }),
      this.prisma.demandeDocument.count({ where }),
    ]);
    return { data: lignes.map((l) => this.versDto(l)), meta: metaPagination(total, page, limit) };
  }

  private async detailInterne(id: string): Promise<DemandeDocumentDetailDto> {
    const ligne = await this.prisma.demandeDocument.findUnique({ where: { id }, select: SELECT_DETAIL });
    if (!ligne) throw new NotFoundException(MESSAGE_INTROUVABLE);
    return this.versDetail(ligne);
  }

  private async charger(
    tx: Tx,
    id: string,
    version: number,
    statuts: readonly StatutDemandeDocument[],
    action: string,
  ): Promise<LigneDetail> {
    const ligne = await tx.demandeDocument.findUnique({ where: { id }, select: SELECT_DETAIL });
    if (!ligne) throw new NotFoundException(MESSAGE_INTROUVABLE);
    if (ligne.version !== version) throw new ConflictException(MESSAGE_CONCURRENCE);
    if (!statuts.includes(ligne.statut)) {
      throw new ConflictException(`La demande ne peut pas être ${action} (statut ${ligne.statut})`);
    }
    return ligne;
  }

  private async mettreAJour(
    tx: Tx,
    id: string,
    version: number,
    data: Prisma.DemandeDocumentUncheckedUpdateManyInput,
  ): Promise<void> {
    const { count } = await tx.demandeDocument.updateMany({
      where: { id, version },
      data: { ...data, version: { increment: 1 } },
    });
    if (count === 0) throw new ConflictException(MESSAGE_CONCURRENCE);
  }

  private versDto(l: LigneResume): DemandeDocumentDto {
    return {
      id: l.id,
      etudiant: {
        id: l.etudiant.id,
        matricule: l.etudiant.matriculeUnique,
        nom: l.etudiant.utilisateur.nom,
        prenom: l.etudiant.utilisateur.prenom,
      },
      type: l.type,
      libelleType: LIBELLES_TYPES[l.type],
      anneeId: l.anneeId,
      anneeLibelle: l.annee.libelle,
      statut: l.statut,
      payante: l.payante,
      parEtudiant: l.deposeParId === l.etudiant.userId,
      document: l.document,
      delivreLe: l.delivreLe,
      version: l.version,
      createdAt: l.createdAt,
    };
  }

  private versDetail(l: LigneDetail): DemandeDocumentDetailDto {
    return {
      ...this.versDto(l),
      motifDemande: l.motifDemande,
      deposeParId: l.deposeParId,
      complement: l.complement,
      conformeLe: l.conformeLe,
      paiementReference: l.paiementReference,
      paiementDate: l.paiementDate ? dateIso(l.paiementDate) : null,
      paiementMontant: l.paiementMontant,
      paiementConstateLe: l.paiementConstateLe,
      genereLe: l.genereLe,
      remisA: l.remisA,
      rejeteLe: l.rejeteLe,
      motifRejet: l.motifRejet,
      annuleeLe: l.annuleeLe,
      motifAnnulation: l.motifAnnulation,
      journal: l.journal,
    };
  }
}
