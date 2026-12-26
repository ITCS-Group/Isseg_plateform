import {
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { EtapeCircuitNotes, Prisma, SessionNotes, StatutValidation } from '@prisma/client';
import { PerimetreService } from '../../academic/perimetre/perimetre.service';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import type { PaginationDto, PaginationMetaDto } from '../../common/dto/pagination.dto';
import { AuditService } from '../../common/audit/audit.service';
import { PrismaService } from '../../database/prisma/prisma.service';
import { resoudrePorteeLecture } from '../portee-lecture';
import { ETAPE_INITIALE_CIRCUIT_NOTES } from './circuit-notes';
import { DecideursCircuitNotesService } from './decideurs-circuit-notes.service';
import { CreateLotNotesDto } from './dto/create-lot-notes.dto';
import type { ListDepotsQueryDto } from './dto/list-depots-query.dto';
import { ListLotNotesQueryDto } from './dto/list-lot-notes-query.dto';
import {
  LotNotesDetailResponseDto,
  LotNotesResponseDto,
  PaginatedLotNotesResponseDto,
} from './dto/lot-notes.response.dto';

/**
 * Rôles dispensés de la vérification « enseignant titulaire du cours » à la
 * création d'un lot. Plus restreint que pour la saisie des notes (où
 * DGA_ETUDES est aussi dispensé) : DGA_ETUDES décide à l'étape Commission
 * Pédagogique, il ne crée pas les lots qu'il aura à valider (séparation des
 * rôles, REGLES_IMPLEMENTATION § 2 règle 2).
 */
const CREATION_OWNERSHIP_EXEMPT_ROLES = ['ADMIN'];

/**
 * Rôles qui voient tous les lots. Un ENSEIGNANT sans aucun de ces rôles ne
 * voit que les lots de ses propres cours. Depuis B-03, le CHEF_DEPARTEMENT
 * est restreint aux lots des filières de son périmètre (même règle que pour
 * la lecture des notes) ; les rôles par étape restent à revoir (D-02).
 */
const UNSCOPED_ROLES = ['ADMIN', 'DGA_ETUDES', 'DIRECTEUR_GENERAL'];

const LOT_NOTES_SELECT = {
  id: true,
  coursClasseId: true,
  anneeId: true,
  session: true,
  etapeCourante: true,
  version: true,
  publieLe: true,
  versionRectificative: true,
  createdAt: true,
  updatedAt: true,
  coursClasse: {
    select: {
      cours: { select: { codeCours: true, titre: true } },
      classe: { select: { codeClasse: true, libelle: true } },
    },
  },
  anneeUniversitaire: { select: { libelle: true } },
  // Dernière présentation aux étudiants (N-02b) : compteurs tenus à jour.
  presentations: {
    orderBy: { numero: 'desc' },
    take: 1,
    select: {
      numero: true,
      ouverteLe: true,
      echeance: true,
      clotureeLe: true,
      transmise: true,
      nombreEtudiants: true,
      nombreValidees: true,
      nombreContestees: true,
      nombreSansReaction: true,
    },
  },
} satisfies Prisma.LotNotesSelect;

const LOT_NOTES_DETAIL_SELECT = {
  ...LOT_NOTES_SELECT,
  decisions: {
    orderBy: { decidedAt: 'asc' },
    select: {
      id: true,
      etape: true,
      decision: true,
      etapeResultante: true,
      approbateurId: true,
      motif: true,
      decidedAt: true,
      approbateur: { select: { nom: true, prenom: true } },
    },
  },
} satisfies Prisma.LotNotesSelect;

type LotNotesRow = Prisma.LotNotesGetPayload<{ select: typeof LOT_NOTES_SELECT }>;
type LotNotesDetailRow = Prisma.LotNotesGetPayload<{ select: typeof LOT_NOTES_DETAIL_SELECT }>;

type Appelant = Pick<AuthenticatedUser, 'id' | 'roles'>;

/**
 * Périmètre de lecture de l'appelant :
 * - `tous` : rôle de lecture globale ;
 * - `restreint` : restriction Prisma sur le cours-classe du lot — ENSEIGNANT
 *   restreint aux lots de ses cours, ou rôle à périmètre (B-03) restreint aux
 *   filières de son périmètre (plus ses propres cours s'il est aussi
 *   ENSEIGNANT) ;
 * - `aucun` : ENSEIGNANT sans fiche `Enseignant` liée à son compte.
 */
type PerimetreLecture =
  | { type: 'tous' }
  | { type: 'restreint'; coursClasse: Prisma.CoursClasseWhereInput }
  | { type: 'aucun' };

/**
 * Lots de notes du circuit de validation (N-01) : création à l'étape
 * SAISIE_ENSEIGNANT et lecture, dont la liste des lots sur lesquels
 * l'appelant peut décider (N-03).
 *
 * Les décisions (approbation, rejet, renvoi) sont dans
 * `TransitionsLotNotesService` (N-03). Les notes d'un lot qui a quitté
 * SAISIE_ENSEIGNANT ne sont plus modifiables directement (N-02, voir
 * `verrou-notes.ts`).
 *
 * Les lectures ne sont pas journalisées comme consultations sensibles : un lot
 * ne contient aucune valeur de note ni donnée d'étudiant, seulement son état
 * dans le circuit.
 */
@Injectable()
export class LotNotesService {
  private readonly logger = new Logger(LotNotesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly perimetres: PerimetreService,
    private readonly decideurs: DecideursCircuitNotesService,
  ) {}

  // ── Création ──────────────────────────────────────────────────────────────

  async create(dto: CreateLotNotesDto, currentUser: Appelant): Promise<LotNotesResponseDto> {
    const session = dto.session ?? SessionNotes.NORMALE;

    try {
      const lot = await this.prisma.$transaction(async (tx) => {
        // Chaîne de propriété en une requête : CoursClasse → CoursScenarise →
        // Enseignant → Personnel. Relations obligatoires : si le cours-classe
        // existe, la chaîne entière existe.
        const coursClasse = await tx.coursClasse.findUnique({
          where: { id: dto.coursClasseId },
          select: {
            id: true,
            cours: {
              select: {
                statutValidation: true,
                enseignant: { select: { personnel: { select: { userId: true } } } },
              },
            },
          },
        });
        if (!coursClasse) {
          throw new NotFoundException(`CoursClasse introuvable (id: ${dto.coursClasseId})`);
        }

        const isExempt = currentUser.roles.some((role) =>
          CREATION_OWNERSHIP_EXEMPT_ROLES.includes(role),
        );
        if (!isExempt && coursClasse.cours.enseignant.personnel.userId !== currentUser.id) {
          throw new ForbiddenException("Vous n'êtes pas l'enseignant titulaire de ce cours.");
        }

        const annee = await tx.anneeUniversitaire.findUnique({
          where: { id: dto.anneeId },
          select: { id: true },
        });
        if (!annee) {
          throw new NotFoundException(`Année universitaire introuvable (id: ${dto.anneeId})`);
        }

        // Même condition que pour la saisie d'une note : un cours non approuvé
        // ne peut pas recevoir de notes, il n'a donc pas de lot à valider.
        if (coursClasse.cours.statutValidation !== StatutValidation.APPROUVE) {
          throw new ConflictException(
            'Le cours doit être approuvé avant de pouvoir constituer un lot de notes.',
          );
        }

        // Un seul lot par (cours-classe, année, session). Le contrôle donne un
        // message précis ; la contrainte unique reste la garantie en cas de
        // requêtes simultanées (P2002, traduit plus bas).
        const existant = await tx.lotNotes.findUnique({
          where: {
            coursClasseId_anneeId_session: {
              coursClasseId: dto.coursClasseId,
              anneeId: dto.anneeId,
              session,
            },
          },
          select: { id: true },
        });
        if (existant) throw this.conflitLotExistant(existant.id);

        const cree = await tx.lotNotes.create({
          data: {
            coursClasseId: dto.coursClasseId,
            anneeId: dto.anneeId,
            session,
            etapeCourante: ETAPE_INITIALE_CIRCUIT_NOTES,
          },
          select: LOT_NOTES_SELECT,
        });

        await this.audit.record(tx, {
          action: 'CREATE',
          entity: 'LotNotes',
          entityId: cree.id,
          actorId: currentUser.id,
          details: {
            coursClasseId: cree.coursClasseId,
            anneeId: cree.anneeId,
            session: cree.session,
            etapeCourante: cree.etapeCourante,
          },
        });

        return cree;
      });

      this.logger.log(
        `LotNotes créé : ${lot.id} (coursClasseId: ${lot.coursClasseId}, anneeId: ${lot.anneeId}, ` +
          `session: ${lot.session}) par ${currentUser.id}`,
      );
      return this.toDto(lot);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw this.conflitLotExistant();
      }
      throw error;
    }
  }

  // ── Lecture ───────────────────────────────────────────────────────────────

  async findAll(
    query: ListLotNotesQueryDto,
    user: Appelant,
  ): Promise<PaginatedLotNotesResponseDto> {
    const perimetre = await this.resolvePerimetre(user, UNSCOPED_ROLES);
    if (perimetre.type === 'aucun') {
      return { data: [], meta: this.buildMeta(0, query) };
    }

    const coursClasseWhere: Prisma.CoursClasseWhereInput = {
      ...(perimetre.type === 'restreint' ? perimetre.coursClasse : {}),
      ...(query.departementId
        ? { classe: { filiere: { departementId: query.departementId } } }
        : {}),
    };

    const where: Prisma.LotNotesWhereInput = {
      etapeCourante: query.etape,
      coursClasseId: query.coursClasseId,
      anneeId: query.anneeId,
      session: query.session,
      ...(Object.keys(coursClasseWhere).length > 0 ? { coursClasse: coursClasseWhere } : {}),
    };

    const [rows, total] = await Promise.all([
      this.prisma.lotNotes.findMany({
        where,
        select: LOT_NOTES_SELECT,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.lotNotes.count({ where }),
    ]);

    return { data: rows.map((row) => this.toDto(row)), meta: this.buildMeta(total, query) };
  }

  /**
   * Détail d'un lot avec l'historique de ses décisions. Pour un ENSEIGNANT, le
   * lot d'un collègue répond 404, comme pour un rôle à périmètre un lot hors de
   * son périmètre (son existence n'est pas révélée).
   */
  async findOne(id: string, user: Appelant): Promise<LotNotesDetailResponseDto> {
    const row = await this.lireDansPerimetre(id, user, UNSCOPED_ROLES, LOT_NOTES_DETAIL_SELECT);
    return this.toDetailDto(row);
  }

  /**
   * Résumé d'un lot accessible à l'appelant, pour une lecture dont les rôles
   * sans restriction diffèrent de ceux de la liste (dépôt d'un lot publié,
   * N-04). Même règle de périmètre que `findOne` : 404 hors périmètre.
   */
  async findResumeDansPerimetre(
    id: string,
    user: Appelant,
    rolesSansRestriction: readonly string[],
  ): Promise<LotNotesResponseDto> {
    return this.toDto(await this.lireDansPerimetre(id, user, rolesSansRestriction, LOT_NOTES_SELECT));
  }

  /**
   * Lots publiés accessibles à l'appelant, les derniers publiés d'abord, pour
   * retrouver un dépôt (N-04). Mêmes règles que `findResumeDansPerimetre` : un
   * lot listé ici est un lot dont l'appelant peut ouvrir le dépôt.
   */
  async findPubliesDansPerimetre(
    query: ListDepotsQueryDto,
    user: Appelant,
    rolesSansRestriction: readonly string[],
  ): Promise<PaginatedLotNotesResponseDto> {
    const perimetre = await this.resolvePerimetre(user, rolesSansRestriction);
    if (perimetre.type === 'aucun') {
      return { data: [], meta: this.buildMeta(0, query) };
    }

    const where: Prisma.LotNotesWhereInput = {
      etapeCourante: EtapeCircuitNotes.PUBLIE,
      anneeId: query.anneeId,
      session: query.session,
      ...(perimetre.type === 'restreint' ? { coursClasse: perimetre.coursClasse } : {}),
      ...(query.q ? { OR: this.rechercheLot(query.q) } : {}),
    };

    const [rows, total] = await Promise.all([
      this.prisma.lotNotes.findMany({
        where,
        select: LOT_NOTES_SELECT,
        orderBy: [{ publieLe: 'desc' }, { id: 'asc' }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.lotNotes.count({ where }),
    ]);

    return { data: rows.map((row) => this.toDto(row)), meta: this.buildMeta(total, query) };
  }

  /**
   * Lots sur lesquels l'appelant peut décider maintenant (N-03) : à une étape
   * où l'un de ses rôles est habilité et couvert par ce rôle (voir
   * `DecideursCircuitNotesService.filtreADecider`). Les plus anciens d'abord.
   */
  async findADecider(
    query: PaginationDto,
    user: Appelant,
  ): Promise<PaginatedLotNotesResponseDto> {
    const where = await this.decideurs.filtreADecider(user);
    if (!where) return { data: [], meta: this.buildMeta(0, query) };

    const [rows, total] = await Promise.all([
      this.prisma.lotNotes.findMany({
        where,
        select: LOT_NOTES_SELECT,
        orderBy: [{ updatedAt: 'asc' }, { id: 'asc' }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.lotNotes.count({ where }),
    ]);

    return { data: rows.map((row) => this.toDto(row)), meta: this.buildMeta(total, query) };
  }

  /**
   * Détail d'un lot SANS contrôle de périmètre de lecture : réservé aux
   * appelants qui ont déjà vérifié le droit de l'utilisateur sur ce lot (la
   * réponse à une décision, N-03).
   */
  async lireDetail(id: string): Promise<LotNotesDetailResponseDto> {
    const row = await this.prisma.lotNotes.findUnique({
      where: { id },
      select: LOT_NOTES_DETAIL_SELECT,
    });
    if (!row) throw this.lotIntrouvable(id);
    return this.toDetailDto(row);
  }

  // ── Helpers privés ────────────────────────────────────────────────────────

  private async lireDansPerimetre<S extends typeof LOT_NOTES_SELECT>(
    id: string,
    user: Appelant,
    rolesSansRestriction: readonly string[],
    select: S,
  ): Promise<Prisma.LotNotesGetPayload<{ select: S }>> {
    const perimetre = await this.resolvePerimetre(user, rolesSansRestriction);
    if (perimetre.type === 'aucun') throw this.lotIntrouvable(id);

    const row = await this.prisma.lotNotes.findFirst({
      where: {
        id,
        ...(perimetre.type === 'restreint' ? { coursClasse: perimetre.coursClasse } : {}),
      },
      select,
    });
    if (!row) throw this.lotIntrouvable(id);
    return row as Prisma.LotNotesGetPayload<{ select: S }>;
  }

  /**
   * Restreint de force la lecture aux lots des cours de l'appelant quand il est
   * ENSEIGNANT sans rôle de lecture globale (même règle que la lecture des
   * notes, cf. NoteEtudiantService), et aux lots des filières de son périmètre
   * pour un rôle à périmètre (B-03). Refus par défaut pour tout autre cas.
   */
  private async resolvePerimetre(
    user: Appelant,
    rolesSansRestriction: readonly string[],
  ): Promise<PerimetreLecture> {
    const portee = await resoudrePorteeLecture(this.perimetres, this.prisma, user, rolesSansRestriction);
    if (portee.type === 'tous') return { type: 'tous' };
    if (portee.type === 'enseignant') {
      return portee.enseignantId
        ? { type: 'restreint', coursClasse: { cours: { enseignantId: portee.enseignantId } } }
        : { type: 'aucun' };
    }
    return {
      type: 'restreint',
      coursClasse: {
        OR: [
          { classe: { filiereId: { in: portee.filiereIds } } },
          ...(portee.enseignantId ? [{ cours: { enseignantId: portee.enseignantId } }] : []),
        ],
      },
    };
  }

  private rechercheLot(q: string): Prisma.LotNotesWhereInput[] {
    const contient = { contains: q, mode: 'insensitive' as const };
    return [
      { coursClasse: { cours: { OR: [{ codeCours: contient }, { titre: contient }] } } },
      { coursClasse: { classe: { OR: [{ codeClasse: contient }, { libelle: contient }] } } },
      { anneeUniversitaire: { libelle: contient } },
    ];
  }

  private buildMeta(total: number, query: PaginationDto): PaginationMetaDto {
    return {
      total,
      page: query.page,
      limit: query.limit,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    };
  }

  private conflitLotExistant(lotId?: string): ConflictException {
    return new ConflictException(
      'Un lot de notes existe déjà pour ce cours-classe, cette année universitaire et cette session' +
        (lotId ? ` (id: ${lotId})` : ''),
    );
  }

  private lotIntrouvable(id: string): NotFoundException {
    return new NotFoundException(`Lot de notes introuvable (id: ${id})`);
  }

  private toDto(row: LotNotesRow): LotNotesResponseDto {
    return {
      id: row.id,
      coursClasseId: row.coursClasseId,
      anneeId: row.anneeId,
      session: row.session,
      etapeCourante: row.etapeCourante,
      version: row.version,
      publieLe: row.publieLe,
      versionRectificative: row.versionRectificative,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      coursCode: row.coursClasse.cours.codeCours,
      coursTitre: row.coursClasse.cours.titre,
      classeCode: row.coursClasse.classe.codeClasse,
      classeLibelle: row.coursClasse.classe.libelle,
      anneeLibelle: row.anneeUniversitaire.libelle,
      presentation: row.presentations[0] ?? null,
    };
  }

  private toDetailDto(row: LotNotesDetailRow): LotNotesDetailResponseDto {
    return {
      ...this.toDto(row),
      decisions: row.decisions.map((d) => ({
        id: d.id,
        etape: d.etape,
        decision: d.decision,
        etapeResultante: d.etapeResultante,
        approbateurId: d.approbateurId,
        approbateurNom: d.approbateur.nom,
        approbateurPrenom: d.approbateur.prenom,
        motif: d.motif,
        decidedAt: d.decidedAt,
      })),
    };
  }
}
