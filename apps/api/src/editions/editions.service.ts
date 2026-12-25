import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  OnModuleInit,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Prisma, StatutPublication, TypePiecePublication, TypePublication } from '@prisma/client';
import { AuditService } from '../common/audit/audit.service';
import { PrismaService } from '../database/prisma/prisma.service';
import { NumerotationService } from '../documents/numerotation.service';
import { StorageService } from '../storage/storage.service';
import {
  AjouterPiecePublicationDto,
  AttribuerIsbnDto,
  CataloguePublicationsQueryDto,
  DeciderPublicationDto,
  DeposerBibliothequeDto,
  DonnerAvisDto,
  EnregistrerPublicationDto,
  ListPublicationsQueryDto,
  ModifierPublicationDto,
  NoticePublicationDto,
  PaginatedCataloguePublicationsDto,
  PaginatedPublicationsDto,
  PublicationDetailDto,
  PublicationDto,
  PublierDto,
  RetirerPublicationDto,
  VersionPublicationDto,
} from './dto/editions.dto';
import { CONFIG_EDITIONS, type ConfigEditions } from './editions.config';
import { type ActionPublication, ETATS_PIECES, TRANSITIONS_PUBLICATION } from './editions.etats';
import { normaliserIsbn } from './isbn';

type Tx = Prisma.TransactionClient;

const ENTITE = 'Publication';

/** Registre de numérotation des codes d'archive (créé par un ADMIN, B-06a). */
export const REGISTRE_PUBLICATIONS = 'PUBLICATIONS';

const NOTICE_SELECT = {
  id: true,
  type: true,
  titre: true,
  auteurs: true,
  revue: true,
  numeroRevue: true,
  isbn: true,
  datePublication: true,
  codeArchive: true,
} satisfies Prisma.PublicationSelect;

const PUBLICATION_SELECT = {
  ...NOTICE_SELECT,
  statut: true,
  tour: true,
  version: true,
  createdAt: true,
} satisfies Prisma.PublicationSelect;

const DETAIL_SELECT = {
  ...PUBLICATION_SELECT,
  resume: true,
  dateDecision: true,
  motifDecision: true,
  isbnAttribueLe: true,
  depotBibliothequeLe: true,
  exemplairesBibliotheque: true,
  motifRetrait: true,
  avis: {
    select: { tour: true, lecteur: true, sens: true, commentaire: true, createdAt: true },
    orderBy: [{ tour: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
  },
  pieces: {
    select: {
      type: true,
      tour: true,
      createdAt: true,
      fichier: { select: { id: true, nomOriginal: true, typeMime: true, taille: true } },
    },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  },
} satisfies Prisma.PublicationSelect;

type NoticeRow = Prisma.PublicationGetPayload<{ select: typeof NOTICE_SELECT }>;
type PublicationRow = Prisma.PublicationGetPayload<{ select: typeof PUBLICATION_SELECT }>;
type DetailRow = Prisma.PublicationGetPayload<{ select: typeof DETAIL_SELECT }>;

/** Ce qu'une action écrit sur la publication, et ce qu'elle laisse dans le journal. */
interface Effet {
  data?: Prisma.PublicationUncheckedUpdateInput;
  details?: Record<string, unknown>;
}

const DECISIONS: Record<DeciderPublicationDto['decision'], ActionPublication> = {
  ACCEPTEE: 'accepter',
  A_REVISER: 'demanderRevision',
  REJETEE: 'rejeter',
};

const jour = (date: Date | null): string | null => date?.toISOString().slice(0, 10) ?? null;

/** Date seule, à minuit UTC (heure de Conakry), jamais postérieure à aujourd'hui. */
function datePassee(valeur: string, champ: string): Date {
  if (valeur > new Date().toISOString().slice(0, 10)) {
    throw new UnprocessableEntityException(`${champ} : date postérieure à ce jour`);
  }
  return new Date(`${valeur}T00:00:00.000Z`);
}

/**
 * Éditions universitaires (chantier E-01).
 *
 * Circuit : manuscrit enregistré → comité de lecture (avis par tour) →
 * décision → ISBN attribué par le service → publication et archivage → copie à
 * la Bibliothèque.
 *
 * Garanties : chaque action verrouille la publication, vérifie son état et la
 * version lue, puis écrit avec l'audit dans la même transaction. Rien n'est
 * supprimé. Une fois parue, une notice ne change plus.
 */
@Injectable()
export class EditionsService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly numerotation: NumerotationService,
    private readonly storage: StorageService,
    @Inject(CONFIG_EDITIONS) private readonly config: ConfigEditions,
  ) {}

  onModuleInit(): void {
    // Manuscrits et rapports : lecteurs du module seulement, même après la
    // publication (le catalogue ne donne que la notice).
    this.storage.enregistrerRegleAcces(ENTITE, async (utilisateur, fichier) => {
      if (!utilisateur.roles.some((role) => this.rolesLecture().includes(role))) return false;
      // Le rattachement se vérifie ici : entity/entityId ne prouvent rien seuls.
      const piece = await this.prisma.piecePublication.findUnique({
        where: { fichierId: fichier.id },
        select: { publicationId: true },
      });
      return piece !== null && piece.publicationId === fichier.entityId;
    });
  }

  // ── Habilitations ─────────────────────────────────────────────────────────

  rolesGestion(): readonly string[] {
    return this.config.rolesGestion;
  }

  rolesDecision(): readonly string[] {
    return this.config.rolesDecision;
  }

  rolesLecture(): readonly string[] {
    const { rolesGestion, rolesDecision, rolesLecture } = this.config;
    return [...new Set([...rolesGestion, ...rolesDecision, ...rolesLecture])];
  }

  // ── Notice ────────────────────────────────────────────────────────────────

  async enregistrer(dto: EnregistrerPublicationDto, actorId: string): Promise<PublicationDetailDto> {
    const notice = this.controlerNotice(dto);
    const { id } = await this.prisma.$transaction(async (tx) => {
      const creee = await tx.publication.create({
        data: { ...notice, enregistreeParId: actorId },
        select: { id: true },
      });
      await this.audit.record(tx, {
        action: 'CREATE',
        entity: ENTITE,
        entityId: creee.id,
        actorId,
        details: { type: notice.type, titre: notice.titre },
      });
      return creee;
    });
    return this.detail(id);
  }

  async modifier(id: string, dto: ModifierPublicationDto, actorId: string): Promise<PublicationDetailDto> {
    const notice = this.controlerNotice(dto);
    return this.agir(id, 'modifier', dto.version, actorId, async (_tx, avant) => ({
      data: notice,
      details: {
        avant: { type: avant.type, titre: avant.titre, auteurs: avant.auteurs },
        apres: { type: notice.type, titre: notice.titre, auteurs: notice.auteurs },
      },
    }));
  }

  // ── Comité de lecture ─────────────────────────────────────────────────────

  /** Transmet au comité : le manuscrit du tour en cours est exigé. */
  async transmettre(id: string, dto: VersionPublicationDto, actorId: string): Promise<PublicationDetailDto> {
    return this.agir(id, 'transmettre', dto.version, actorId, async (tx, { tour }) => {
      await this.exigerPiece(tx, id, TypePiecePublication.MANUSCRIT, tour, 'Joindre le manuscrit de ce tour de lecture');
      return { details: { tour } };
    });
  }

  /** Saisit l'avis d'un membre du comité : un seul par lecteur et par tour. */
  async donnerAvis(id: string, dto: DonnerAvisDto, actorId: string): Promise<PublicationDetailDto> {
    return this.agir(id, 'donnerAvis', null, actorId, async (tx, { tour }) => {
      const deja = await tx.avisLecture.findFirst({
        where: { publicationId: id, tour, lecteur: { equals: dto.lecteur, mode: 'insensitive' } },
        select: { id: true },
      });
      if (deja) throw new ConflictException('Ce lecteur a déjà rendu un avis pour ce tour de lecture');
      const avis = await tx.avisLecture.create({
        data: {
          publicationId: id,
          tour,
          lecteur: dto.lecteur,
          sens: dto.sens,
          commentaire: dto.commentaire ?? null,
          saisiParId: actorId,
        },
        select: { id: true },
      });
      return { details: { avisId: avis.id, tour, sens: dto.sens } };
    });
  }

  /** Décision du comité, après le nombre d'avis exigé pour le tour en cours. */
  async decider(id: string, dto: DeciderPublicationDto, actorId: string): Promise<PublicationDetailDto> {
    const dateDecision = datePassee(dto.dateDecision, 'dateDecision');
    return this.agir(id, DECISIONS[dto.decision], dto.version, actorId, async (tx, { tour }) => {
      const avis = await tx.avisLecture.count({ where: { publicationId: id, tour } });
      if (avis < this.config.avisMinimum) {
        throw new UnprocessableEntityException(
          `Avis de lecture insuffisants pour ce tour : ${avis} sur ${this.config.avisMinimum} exigé(s)`,
        );
      }
      return {
        data: {
          dateDecision,
          motifDecision: dto.motif ?? null,
          ...(dto.decision === 'A_REVISER' && { tour: tour + 1 }),
        },
        details: { decision: dto.decision, dateDecision: dto.dateDecision, tour, avis },
      };
    });
  }

  // ── ISBN, publication, Bibliothèque ───────────────────────────────────────

  /** Saisie tracée de l'ISBN attribué par le service ; remplacement motivé. */
  async attribuerIsbn(id: string, dto: AttribuerIsbnDto, actorId: string): Promise<PublicationDetailDto> {
    const isbn = normaliserIsbn(dto.isbn);
    if (!isbn) throw new BadRequestException('ISBN-13 invalide : vérifier les chiffres (clé de contrôle)');
    return this.agir(id, 'attribuerIsbn', dto.version, actorId, async (_tx, avant) => {
      if (avant.isbn === isbn) throw new ConflictException('Cet ISBN est déjà attribué à cette publication');
      if (avant.isbn && !dto.motif) {
        throw new BadRequestException('motif : obligatoire pour remplacer un ISBN déjà attribué');
      }
      return {
        data: { isbn, isbnAttribueLe: new Date() },
        details: { avant: avant.isbn, apres: isbn, motif: dto.motif ?? null },
      };
    });
  }

  /** Publication et archivage : la version finale est exigée, l'ISBN selon le type. */
  async publier(id: string, dto: PublierDto, actorId: string): Promise<PublicationDetailDto> {
    const datePublication = datePassee(dto.datePublication, 'datePublication');
    return this.agir(id, 'publier', dto.version, actorId, async (tx, avant) => {
      if (!avant.isbn && this.config.typesIsbnObligatoire.includes(avant.type)) {
        throw new UnprocessableEntityException('ISBN obligatoire avant la publication de ce type');
      }
      await this.exigerPiece(tx, id, TypePiecePublication.VERSION_FINALE, avant.tour, 'Joindre la version finale à archiver');
      const codeArchive = await this.codeArchive(tx, dto.codeArchive);
      return {
        data: { datePublication, codeArchive },
        details: {
          codeArchive,
          codeSaisi: dto.codeArchive !== undefined,
          datePublication: dto.datePublication,
          isbn: avant.isbn,
        },
      };
    });
  }

  /** Remise de la copie à la Bibliothèque, une seule fois. */
  async deposerBibliotheque(
    id: string,
    dto: DeposerBibliothequeDto,
    actorId: string,
  ): Promise<PublicationDetailDto> {
    const date = datePassee(dto.dateDepot, 'dateDepot');
    return this.agir(id, 'deposerBibliotheque', dto.version, actorId, async (_tx, avant) => {
      if (avant.depotBibliothequeLe) {
        throw new ConflictException('La copie a déjà été déposée à la Bibliothèque');
      }
      return {
        data: { depotBibliothequeLe: date, exemplairesBibliotheque: dto.exemplaires },
        details: { dateDepot: dto.dateDepot, exemplaires: dto.exemplaires },
      };
    });
  }

  async retirer(id: string, dto: RetirerPublicationDto, actorId: string): Promise<PublicationDetailDto> {
    return this.agir(id, 'retirer', dto.version, actorId, async (_tx, avant) => ({
      data: { motifRetrait: dto.motif },
      details: { depuis: avant.statut, motif: dto.motif },
    }));
  }

  // ── Pièces ────────────────────────────────────────────────────────────────

  async ajouterPiece(
    id: string,
    dto: AjouterPiecePublicationDto,
    actorId: string,
  ): Promise<PublicationDetailDto> {
    await this.prisma.$transaction(async (tx) => {
      const { statut, tour } = await this.verrouiller(tx, id);
      if (!ETATS_PIECES[dto.type].includes(statut)) {
        throw new ConflictException(`Pièce ${dto.type} non recevable : la publication est ${statut}`);
      }
      const fichier = await tx.fichierStocke.findUnique({
        where: { id: dto.fichierId },
        select: { deposeParId: true, entity: true, entityId: true, piecePublication: { select: { id: true } } },
      });
      if (!fichier || fichier.deposeParId !== actorId) {
        throw new NotFoundException('Fichier introuvable parmi vos dépôts');
      }
      if (fichier.entity !== ENTITE || fichier.entityId !== id) {
        throw new UnprocessableEntityException(
          'Le fichier doit être déposé pour cette publication (entity=Publication, entityId=son identifiant)',
        );
      }
      if (fichier.piecePublication) throw new ConflictException('Fichier déjà joint à cette publication');
      await tx.piecePublication.create({
        data: { publicationId: id, fichierId: dto.fichierId, type: dto.type, tour, ajouteeParId: actorId },
      });
      await tx.publication.update({ where: { id }, data: { version: { increment: 1 } } });
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: ENTITE,
        entityId: id,
        actorId,
        details: { operation: 'ajouterPiece', fichierId: dto.fichierId, type: dto.type, tour },
      });
    });
    return this.detail(id);
  }

  // ── Lecture ───────────────────────────────────────────────────────────────

  async lister(query: ListPublicationsQueryDto): Promise<PaginatedPublicationsDto> {
    const { page, limit, statut, type, q } = query;
    const where: Prisma.PublicationWhereInput = { statut, type, ...titreContenant(q) };
    const [lignes, total] = await Promise.all([
      this.prisma.publication.findMany({
        where,
        select: PUBLICATION_SELECT,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.publication.count({ where }),
    ]);
    return {
      data: lignes.map(versPublication),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  /** Publications parues, pour tout compte connecté : notice seulement. */
  async catalogue(query: CataloguePublicationsQueryDto): Promise<PaginatedCataloguePublicationsDto> {
    const { page, limit, type, q } = query;
    const where: Prisma.PublicationWhereInput = {
      statut: StatutPublication.PUBLIEE,
      type,
      ...titreContenant(q),
    };
    const [lignes, total] = await Promise.all([
      this.prisma.publication.findMany({
        where,
        select: NOTICE_SELECT,
        orderBy: [{ datePublication: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.publication.count({ where }),
    ]);
    return {
      data: lignes.map(versNotice),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  async detail(id: string): Promise<PublicationDetailDto> {
    const publication = await this.prisma.publication.findUnique({ where: { id }, select: DETAIL_SELECT });
    if (!publication) throw new NotFoundException('Publication introuvable');
    return versDetail(publication);
  }

  // ── Outils ────────────────────────────────────────────────────────────────

  /**
   * Action sur une publication, en une transaction : verrou de la ligne,
   * contrôle de l'état et de la version lue, effet, nouvel état, audit. Un avis
   * n'exige pas de version (`null`) mais l'augmente : une décision prise sans
   * l'avoir vu est refusée.
   */
  private async agir(
    id: string,
    action: ActionPublication,
    version: number | null,
    actorId: string,
    preparer: (tx: Tx, avant: PublicationRow & { depotBibliothequeLe: Date | null }) => Promise<Effet>,
  ): Promise<PublicationDetailDto> {
    const { depuis, vers } = TRANSITIONS_PUBLICATION[action];
    try {
      await this.prisma.$transaction(async (tx) => {
        const avant = await this.verrouiller(tx, id);
        if (!depuis.includes(avant.statut)) {
          throw new ConflictException(`Action impossible : la publication est ${avant.statut}`);
        }
        if (version !== null && version !== avant.version) {
          throw new ConflictException('La publication a été modifiée entre-temps : relire puis recommencer');
        }
        const { data, details } = await preparer(tx, avant);
        await tx.publication.update({
          where: { id },
          data: { ...data, ...(vers && { statut: vers }), version: { increment: 1 } },
        });
        await this.audit.record(tx, {
          action: 'UPDATE',
          entity: ENTITE,
          entityId: id,
          actorId,
          details: { operation: action, statut: vers ?? avant.statut, ...details },
        });
      });
    } catch (erreur) {
      if (erreur instanceof Prisma.PrismaClientKnownRequestError && erreur.code === 'P2002') {
        const cible = String(erreur.meta?.target ?? '');
        if (cible.includes('isbn')) {
          throw new ConflictException('Cet ISBN est déjà attribué à une autre publication');
        }
        if (cible.includes('codeArchive')) {
          throw new ConflictException('Ce code d’archive est déjà utilisé par une autre publication');
        }
      }
      throw erreur;
    }
    return this.detail(id);
  }

  private async verrouiller(tx: Tx, id: string) {
    await tx.$queryRaw`SELECT 1 FROM "Publication" WHERE "id" = ${id} FOR UPDATE`;
    const publication = await tx.publication.findUnique({
      where: { id },
      select: { ...PUBLICATION_SELECT, depotBibliothequeLe: true },
    });
    if (!publication) throw new NotFoundException('Publication introuvable');
    return publication;
  }

  private async exigerPiece(
    tx: Tx,
    publicationId: string,
    type: TypePiecePublication,
    tour: number,
    message: string,
  ): Promise<void> {
    const pieces = await tx.piecePublication.count({ where: { publicationId, type, tour } });
    if (pieces === 0) throw new UnprocessableEntityException(message);
  }

  /**
   * Code d'archive saisi, ou numéro du registre PUBLICATIONS. Un code saisi ne
   * peut pas prendre la forme des numéros du registre : il bloquerait plus tard
   * l'attribution automatique du même numéro.
   */
  private async codeArchive(tx: Tx, saisi: string | undefined): Promise<string> {
    if (saisi === undefined) {
      return (await this.numerotation.attribuer(tx, REGISTRE_PUBLICATIONS, new Date())).numero;
    }
    const registre = await tx.registreNumerotation.findUnique({
      where: { code: REGISTRE_PUBLICATIONS },
      select: { prefixe: true },
    });
    if (registre && saisi.toUpperCase().startsWith(`${registre.prefixe.toUpperCase()}-`)) {
      throw new UnprocessableEntityException(
        `codeArchive : la forme « ${registre.prefixe}-… » est réservée à l’attribution automatique`,
      );
    }
    return saisi;
  }

  private controlerNotice(dto: EnregistrerPublicationDto) {
    const { type, titre, auteurs, resume = null, revue = null, numeroRevue = null } = dto;
    if (type === TypePublication.NUMERO_REVUE) {
      if (!revue || !numeroRevue) {
        throw new BadRequestException('revue et numeroRevue : obligatoires pour un numéro de revue');
      }
      if (!this.config.revues.includes(revue)) {
        throw new UnprocessableEntityException(`revue : attendue parmi ${this.config.revues.join(', ')}`);
      }
    } else if (revue || numeroRevue) {
      throw new BadRequestException('revue et numeroRevue : réservés aux numéros de revue');
    }
    return { type, titre, auteurs, resume, revue, numeroRevue };
  }
}

function titreContenant(q: string | undefined): Prisma.PublicationWhereInput {
  return q ? { titre: { contains: q, mode: 'insensitive' } } : {};
}

function versNotice(p: NoticeRow): NoticePublicationDto {
  return { ...p, datePublication: jour(p.datePublication) };
}

function versPublication({ createdAt, ...p }: PublicationRow): PublicationDto {
  return { ...p, datePublication: jour(p.datePublication), creeLe: createdAt };
}

function versDetail(p: DetailRow): PublicationDetailDto {
  const { avis, pieces, ...reste } = p;
  return {
    ...versPublication(reste),
    resume: p.resume,
    dateDecision: jour(p.dateDecision),
    motifDecision: p.motifDecision,
    isbnAttribueLe: p.isbnAttribueLe,
    depotBibliothequeLe: jour(p.depotBibliothequeLe),
    exemplairesBibliotheque: p.exemplairesBibliotheque,
    motifRetrait: p.motifRetrait,
    avis: avis.map(({ createdAt, ...a }) => ({ ...a, saisiLe: createdAt })),
    pieces: pieces.map(({ fichier: { id: fichierId, ...fichier }, createdAt, ...piece }) => ({
      fichierId,
      ...piece,
      ...fichier,
      ajouteeLe: createdAt,
    })),
  };
}
