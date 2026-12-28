import {
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, StatutValidation } from '@prisma/client';
import { PerimetreService } from '../../academic/perimetre/perimetre.service';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import type { PaginationMetaDto } from '../../common/dto/pagination.dto';
import { AuditService } from '../../common/audit/audit.service';
import { PrismaService } from '../../database/prisma/prisma.service';
import { CreateEpreuveDto } from './dto/create-epreuve.dto';
import { ListEpreuveQueryDto } from './dto/list-epreuve-query.dto';
import { EpreuveResponseDto, PaginatedEpreuveResponseDto } from './dto/epreuve.response.dto';

const EPREUVE_SELECT = {
  id: true,
  coursClasseId: true,
  type: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.EpreuveSelect;

type EpreuveRow = Prisma.EpreuveGetPayload<{ select: typeof EPREUVE_SELECT }>;

/**
 * Rôles qui lisent toutes les épreuves. ENSEIGNANT y figure : avant B-03, la
 * lecture des épreuves n'était restreinte pour aucun rôle, et ce chantier ne
 * modifie que les rôles à périmètre. CHEF_DEPARTEMENT (et tout rôle à
 * périmètre) ne voit que les épreuves des cours-classes des filières de son
 * périmètre.
 */
const UNSCOPED_ROLES = ['ADMIN', 'DGA_ETUDES', 'ENSEIGNANT'];

type Appelant = Pick<AuthenticatedUser, 'id' | 'roles'>;

@Injectable()
export class EpreuveService {
  private readonly logger = new Logger(EpreuveService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly perimetres: PerimetreService,
  ) {}

  // ── Lecture ───────────────────────────────────────────────────────────────

  async findAll(query: ListEpreuveQueryDto, user: Appelant): Promise<PaginatedEpreuveResponseDto> {
    const restriction = await this.restriction(user);
    const where: Prisma.EpreuveWhereInput = {
      coursClasseId: query.coursClasseId,
      type: query.type,
      ...(restriction && { AND: [restriction] }),
    };

    const [rows, total] = await Promise.all([
      this.prisma.epreuve.findMany({
        where,
        select: EPREUVE_SELECT,
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.epreuve.count({ where }),
    ]);

    const meta: PaginationMetaDto = {
      total,
      page: query.page,
      limit: query.limit,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    };
    return { data: rows.map(this.toDto), meta };
  }

  /** Hors périmètre (B-03) : 404, l'existence n'est pas révélée. */
  async findOne(id: string, user: Appelant): Promise<EpreuveResponseDto> {
    return this.toDto(await this.findRowOrThrow(id, await this.restriction(user)));
  }

  // ── Création ──────────────────────────────────────────────────────────────

  async create(dto: CreateEpreuveDto, actorId: string): Promise<EpreuveResponseDto> {
    const coursClasse = await this.prisma.coursClasse.findUnique({
      where: { id: dto.coursClasseId },
      include: { cours: true },
    });
    if (!coursClasse) {
      throw new NotFoundException(`CoursClasse introuvable (id: ${dto.coursClasseId})`);
    }

    if (coursClasse.cours.statutValidation !== StatutValidation.APPROUVE) {
      throw new ConflictException(
        'Le cours doit être approuvé avant de pouvoir recevoir une épreuve.',
      );
    }

    const created = await this.prisma.$transaction(async (tx) => {
      const epreuve = await tx.epreuve.create({
        data: { coursClasseId: dto.coursClasseId, type: dto.type },
        select: EPREUVE_SELECT,
      });

      await this.audit.record(tx, {
        action: 'CREATE',
        entity: 'Epreuve',
        entityId: epreuve.id,
        actorId,
        details: { coursClasseId: dto.coursClasseId, type: dto.type },
      });

      return epreuve;
    });

    this.logger.log(`Epreuve créée (coursClasseId: ${dto.coursClasseId}, type: ${dto.type})`);
    return this.toDto(created);
  }

  // ── Suppression ───────────────────────────────────────────────────────────

  /**
   * Une épreuve sans note n'entre dans aucun lot ni aucun calcul : son
   * enseignant titulaire peut la retirer, quelle que soit l'étape du lot.
   */
  async remove(id: string, user: Appelant): Promise<void> {
    // Type et cours-classe capturés avant la suppression.
    const epreuve = await this.prisma.epreuve.findUnique({
      where: { id },
      select: {
        coursClasseId: true,
        type: true,
        coursClasse: {
          select: {
            cours: { select: { enseignant: { select: { personnel: { select: { userId: true } } } } } },
          },
        },
      },
    });
    if (!epreuve) throw new NotFoundException(`Epreuve introuvable (id: ${id})`);

    const titulaireId = epreuve.coursClasse.cours.enseignant.personnel.userId;
    if (!user.roles.includes('ADMIN') && titulaireId !== user.id) {
      throw new ForbiddenException("Vous n'êtes pas l'enseignant titulaire de ce cours.");
    }

    const notesCount = await this.prisma.noteEtudiant.count({ where: { epreuveId: id } });
    if (notesCount > 0) {
      throw new ConflictException(
        `Impossible de supprimer cette épreuve : ${notesCount} note(s) y sont encore rattachée(s).`,
      );
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.epreuve.delete({ where: { id } }).catch((e: unknown) => {
        // Note saisie depuis le comptage : la clé étrangère protège l'épreuve.
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2003') {
          throw new ConflictException(
            "Impossible de supprimer cette épreuve : une note vient d'y être saisie.",
          );
        }
        throw e;
      });

      await this.audit.record(tx, {
        action: 'DELETE',
        entity: 'Epreuve',
        entityId: id,
        actorId: user.id,
        details: { coursClasseId: epreuve.coursClasseId, type: epreuve.type },
      });
    });

    this.logger.log(`Epreuve supprimée : ${id}`);
  }

  // ── Helpers privés ────────────────────────────────────────────────────────

  /** Restriction Prisma de l'appelant ; `null` = aucune (lecture complète). */
  private async restriction(user: Appelant): Promise<Prisma.EpreuveWhereInput | null> {
    const perimetre = await this.perimetres.pour(user, UNSCOPED_ROLES);
    return perimetre === null
      ? null
      : { coursClasse: { classe: { filiereId: { in: perimetre.filiereIds } } } };
  }

  private async findRowOrThrow(
    id: string,
    restriction: Prisma.EpreuveWhereInput | null,
  ): Promise<EpreuveRow> {
    const row = await this.prisma.epreuve.findUnique({
      where: { id, ...(restriction && { AND: [restriction] }) },
      select: EPREUVE_SELECT,
    });
    if (!row) throw new NotFoundException(`Epreuve introuvable (id: ${id})`);
    return row;
  }

  private toDto(row: EpreuveRow): EpreuveResponseDto {
    return {
      id: row.id,
      coursClasseId: row.coursClasseId,
      type: row.type,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }
}
