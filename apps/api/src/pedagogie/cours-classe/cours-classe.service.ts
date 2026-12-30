import { ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma, StatutValidation } from '@prisma/client';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import type { PaginationMetaDto } from '../../common/dto/pagination.dto';
import { PerimetreService } from '../../academic/perimetre/perimetre.service';
import { AuditService } from '../../common/audit/audit.service';
import { PrismaService } from '../../database/prisma/prisma.service';
import { MoodleSyncService } from '../../lms-moodle/moodle-sync.service';
import { PorteeLecture, resoudrePorteeLecture } from '../portee-lecture';
import { CreateCoursClasseDto } from './dto/create-cours-classe.dto';
import { ListCoursClasseQueryDto } from './dto/list-cours-classe-query.dto';
import {
  CoursClasseResponseDto,
  PaginatedCoursClasseResponseDto,
} from './dto/cours-classe.response.dto';

/**
 * Rôles qui voient toutes les associations. Depuis B-03, CHEF_DEPARTEMENT n'en
 * fait plus partie : il ne voit que les cours-classes des filières de son
 * périmètre (voir `../portee-lecture.ts`).
 */
const UNSCOPED_ROLES = ['ADMIN', 'DGA_ETUDES'];

const COURS_CLASSE_SELECT = {
  id: true,
  coursId: true,
  classeId: true,
  createdAt: true,
  cours: { select: { codeCours: true, titre: true } },
  classe: { select: { codeClasse: true, libelle: true, niveau: true } },
} satisfies Prisma.CoursClasseSelect;

type CoursClasseRow = Prisma.CoursClasseGetPayload<{ select: typeof COURS_CLASSE_SELECT }>;

/**
 * Restriction de périmètre (B-03) d'un rôle à périmètre : cours-classes des
 * filières de son périmètre, plus ses propres cours s'il est aussi
 * ENSEIGNANT. `null` pour les autres portées (la restriction enseignant seule
 * est portée par le filtre `enseignantId`).
 */
function restrictionCoursClasse(portee: PorteeLecture): Prisma.CoursClasseWhereInput | null {
  if (portee.type !== 'perimetre') return null;
  return {
    OR: [
      { classe: { filiereId: { in: portee.filiereIds } } },
      ...(portee.enseignantId ? [{ cours: { enseignantId: portee.enseignantId } }] : []),
    ],
  };
}

@Injectable()
export class CoursClasseService {
  private readonly logger = new Logger(CoursClasseService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly moodle: MoodleSyncService,
    private readonly perimetres: PerimetreService,
  ) {}

  // ── Lecture ───────────────────────────────────────────────────────────────

  async findAll(
    query: ListCoursClasseQueryDto,
    user: Pick<AuthenticatedUser, 'id' | 'roles'>,
  ): Promise<PaginatedCoursClasseResponseDto> {
    const portee = await this.portee(user);
    if (portee.type === 'enseignant' && portee.enseignantId === null) {
      // ENSEIGNANT sans fiche Enseignant liée à son compte : aucun cours à afficher.
      return { data: [], meta: this.buildMeta(0, query) };
    }
    // Un ENSEIGNANT sans autre rôle est forcé sur ses propres cours : le filtre
    // `enseignantId` fourni est ignoré. Dans les autres cas, c'est un simple filtre.
    const enseignantId = portee.type === 'enseignant' ? portee.enseignantId : query.enseignantId;
    const restriction = restrictionCoursClasse(portee);

    const where: Prisma.CoursClasseWhereInput = {
      coursId: query.coursId,
      classeId: query.classeId,
      ...(enseignantId ? { cours: { enseignantId } } : {}),
      ...(restriction && { AND: [restriction] }),
    };

    const [rows, total] = await Promise.all([
      this.prisma.coursClasse.findMany({
        where,
        select: COURS_CLASSE_SELECT,
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.coursClasse.count({ where }),
    ]);

    return { data: rows.map(this.toDto), meta: this.buildMeta(total, query) };
  }

  private buildMeta(total: number, query: ListCoursClasseQueryDto): PaginationMetaDto {
    return {
      total,
      page: query.page,
      limit: query.limit,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    };
  }

  /**
   * Portée de lecture de l'appelant : ADMIN et DGA_ETUDES voient tout ; un
   * ENSEIGNANT seul est restreint à ses cours (il ne peut pas consulter ceux
   * d'un collègue via `?enseignantId=`) ; un rôle à périmètre (B-03) voit les
   * cours-classes des filières de son périmètre, plus ses propres cours s'il
   * est aussi ENSEIGNANT.
   */
  private portee(user: Pick<AuthenticatedUser, 'id' | 'roles'>): Promise<PorteeLecture> {
    return resoudrePorteeLecture(this.perimetres, this.prisma, user, UNSCOPED_ROLES);
  }

  /**
   * Détail d'une association. Hors périmètre (rôle à périmètre, B-03) : 404,
   * l'existence n'est pas révélée. Un ENSEIGNANT seul n'est pas restreint
   * ici (comportement antérieur à B-03, conservé).
   */
  async findOne(
    id: string,
    user: Pick<AuthenticatedUser, 'id' | 'roles'>,
  ): Promise<CoursClasseResponseDto> {
    const restriction = restrictionCoursClasse(await this.portee(user));
    return this.toDto(await this.findRowOrThrow(id, restriction));
  }

  // ── Création ──────────────────────────────────────────────────────────────

  async create(
    dto: CreateCoursClasseDto,
    actorId: string,
  ): Promise<CoursClasseResponseDto> {
    const cours = await this.prisma.coursScenarise.findUnique({ where: { id: dto.coursId } });
    if (!cours) {
      throw new NotFoundException(`CoursScenarise introuvable (id: ${dto.coursId})`);
    }

    const classe = await this.prisma.classe.findUnique({ where: { id: dto.classeId } });
    if (!classe) {
      throw new NotFoundException(`Classe introuvable (id: ${dto.classeId})`);
    }

    if (cours.statutValidation !== StatutValidation.APPROUVE) {
      throw new ConflictException(
        'Le cours doit être approuvé avant de pouvoir être associé à une classe.',
      );
    }

    await this.assertAssociationFree(dto.coursId, dto.classeId);

    const created = await this.prisma.$transaction(async (tx) => {
      const association = await tx.coursClasse.create({
        data: { coursId: dto.coursId, classeId: dto.classeId },
        select: COURS_CLASSE_SELECT,
      });

      await this.audit.record(tx, {
        action: 'CREATE',
        entity: 'CoursClasse',
        entityId: association.id,
        actorId,
        details: { coursId: dto.coursId, classeId: dto.classeId },
      });

      // Synchronisation Moodle (B-10b) : le cours, approuvé, est rattaché à
      // une classe → catégorie de la filière, comptes, cours Moodle, puis
      // inscription de l'enseignant et des étudiants actifs de la classe.
      await this.moodle.coursClasseRattache(tx, association.id);

      return association;
    });

    this.logger.log(
      `Association CoursClasse créée (coursId: ${dto.coursId}, classeId: ${dto.classeId})`,
    );
    return this.toDto(created);
  }

  // ── Suppression ───────────────────────────────────────────────────────────

  async remove(id: string, actorId: string): Promise<void> {
    // Cours et classe capturés AVANT la suppression : la trace doit rester
    // lisible une fois l'association effacée.
    const association = await this.findRowOrThrow(id, null);

    const epreuvesCount = await this.prisma.epreuve.count({ where: { coursClasseId: id } });
    if (epreuvesCount > 0) {
      throw new ConflictException(
        `Impossible de supprimer cette association : ${epreuvesCount} épreuve(s) y sont encore rattachée(s).`,
      );
    }

    const creneauxCount = await this.prisma.creneauCours.count({ where: { coursClasseId: id } });
    if (creneauxCount > 0) {
      throw new ConflictException(
        `Impossible de supprimer cette association : ${creneauxCount} créneau(x) de l'emploi du temps l'utilisent encore.`,
      );
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.coursClasse.delete({ where: { id } });

      await this.audit.record(tx, {
        action: 'DELETE',
        entity: 'CoursClasse',
        entityId: id,
        actorId,
        details: { coursId: association.coursId, classeId: association.classeId },
      });
    });

    this.logger.log(`Association CoursClasse supprimée : ${id}`);
  }

  // ── Helpers privés ────────────────────────────────────────────────────────

  private async findRowOrThrow(
    id: string,
    restriction: Prisma.CoursClasseWhereInput | null,
  ): Promise<CoursClasseRow> {
    const row = await this.prisma.coursClasse.findUnique({
      where: { id, ...(restriction && { AND: [restriction] }) },
      select: COURS_CLASSE_SELECT,
    });
    if (!row) throw new NotFoundException(`Association CoursClasse introuvable (id: ${id})`);
    return row;
  }

  private async assertAssociationFree(coursId: string, classeId: string): Promise<void> {
    const existing = await this.prisma.coursClasse.findUnique({
      where: { coursId_classeId: { coursId, classeId } },
    });
    if (existing) {
      throw new ConflictException('Cette association cours/classe existe déjà.');
    }
  }

  private toDto(row: CoursClasseRow): CoursClasseResponseDto {
    return {
      id: row.id,
      coursId: row.coursId,
      classeId: row.classeId,
      createdAt: row.createdAt,
      coursCode: row.cours.codeCours,
      coursTitre: row.cours.titre,
      classeCode: row.classe.codeClasse,
      classeLibelle: row.classe.libelle,
      classeNiveau: row.classe.niveau,
    };
  }
}
