import { ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import { PrismaService } from '../../database/prisma/prisma.service';
import { detailsModification, metaPagination } from '../academic.helpers';
import { CreateFiliereDto } from './dto/create-filiere.dto';
import { FiliereResponseDto, PaginatedFiliereResponseDto } from './dto/filiere.response.dto';
import { ListFiliereQueryDto } from './dto/list-filiere-query.dto';
import { UpdateFiliereDto } from './dto/update-filiere.dto';

// ── Sélection Prisma ─────────────────────────────────────────────────────────

const FILIERE_SELECT = {
  id: true,
  code: true,
  nom: true,
  description: true,
  departementId: true,
  createdAt: true,
  updatedAt: true,
  departement: { select: { code: true, nom: true } },
} satisfies Prisma.FiliereSelect;

type FiliereRow = Prisma.FiliereGetPayload<{ select: typeof FILIERE_SELECT }>;

// ────────────────────────────────────────────────────────────────────────────

/**
 * Référentiel des filières (P0-04).
 *
 * Une filière peut être rattachée à un département (relation facultative en
 * base). Elle ne peut pas être supprimée tant que des classes y sont
 * rattachées (409).
 */
@Injectable()
export class FiliereService {
  private readonly logger = new Logger(FiliereService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  // ── Lecture ───────────────────────────────────────────────────────────────

  async findAll(query: ListFiliereQueryDto): Promise<PaginatedFiliereResponseDto> {
    const where: Prisma.FiliereWhereInput = {
      departementId: query.departementId,
      ...(query.q
        ? {
            OR: [
              { code: { contains: query.q, mode: 'insensitive' } },
              { nom: { contains: query.q, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [rows, total] = await Promise.all([
      this.prisma.filiere.findMany({
        where,
        select: FILIERE_SELECT,
        orderBy: { code: 'asc' },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.filiere.count({ where }),
    ]);

    return { data: rows, meta: metaPagination(total, query.page, query.limit) };
  }

  async findOne(id: string): Promise<FiliereResponseDto> {
    return this.findRowOrThrow(id);
  }

  // ── Création ──────────────────────────────────────────────────────────────

  async create(dto: CreateFiliereDto, actorId: string): Promise<FiliereResponseDto> {
    await this.assertCodeLibre(dto.code);
    if (dto.departementId) await this.assertDepartementExiste(dto.departementId);

    const filiere = await this.prisma.$transaction(async (tx) => {
      const creee = await tx.filiere.create({
        data: {
          code: dto.code,
          nom: dto.nom,
          description: dto.description ?? null,
          departementId: dto.departementId ?? null,
        },
        select: FILIERE_SELECT,
      });

      await this.audit.record(tx, {
        action: 'CREATE',
        entity: 'Filiere',
        entityId: creee.id,
        actorId,
        details: { code: creee.code, nom: creee.nom, departementId: creee.departementId },
      });

      return creee;
    });

    this.logger.log(`Filière créée : ${filiere.code}`);
    return filiere;
  }

  // ── Mise à jour ───────────────────────────────────────────────────────────

  async update(id: string, dto: UpdateFiliereDto, actorId: string): Promise<FiliereResponseDto> {
    const avant = await this.findRowOrThrow(id);

    if (dto.code !== undefined) await this.assertCodeLibre(dto.code, id);
    if (dto.departementId) await this.assertDepartementExiste(dto.departementId);

    const filiere = await this.prisma.$transaction(async (tx) => {
      const modifiee = await tx.filiere.update({
        where: { id },
        data: {
          code: dto.code,
          nom: dto.nom,
          description: dto.description,
          departementId: dto.departementId,
        },
        select: FILIERE_SELECT,
      });

      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'Filiere',
        entityId: id,
        actorId,
        details: detailsModification(avant, { ...dto }),
      });

      return modifiee;
    });

    return filiere;
  }

  // ── Suppression ───────────────────────────────────────────────────────────

  async remove(id: string, actorId: string): Promise<void> {
    // Code capturé AVANT la suppression : l'audit ne relit jamais une ligne effacée.
    const filiere = await this.prisma.filiere.findUnique({
      where: { id },
      select: { code: true, nom: true, _count: { select: { classes: true } } },
    });
    if (!filiere) throw new NotFoundException(`Filière introuvable (id: ${id})`);

    if (filiere._count.classes > 0) {
      throw new ConflictException(
        `Impossible de supprimer : ${filiere._count.classes} classe(s) sont rattachées à cette filière`,
      );
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.filiere.delete({ where: { id } });

      await this.audit.record(tx, {
        action: 'DELETE',
        entity: 'Filiere',
        entityId: id,
        actorId,
        details: { code: filiere.code, nom: filiere.nom },
      });
    });

    this.logger.log(`Filière supprimée : ${filiere.code}`);
  }

  // ── Helpers privés ────────────────────────────────────────────────────────

  private async findRowOrThrow(id: string): Promise<FiliereRow> {
    const filiere = await this.prisma.filiere.findUnique({
      where: { id },
      select: FILIERE_SELECT,
    });
    if (!filiere) throw new NotFoundException(`Filière introuvable (id: ${id})`);
    return filiere;
  }

  private async assertCodeLibre(code: string, excludeId?: string): Promise<void> {
    const existante = await this.prisma.filiere.findUnique({
      where: { code },
      select: { id: true },
    });
    if (existante && existante.id !== excludeId) {
      throw new ConflictException(`Le code de filière "${code}" est déjà utilisé`);
    }
  }

  private async assertDepartementExiste(departementId: string): Promise<void> {
    const departement = await this.prisma.departement.findUnique({
      where: { id: departementId },
      select: { id: true },
    });
    if (!departement) {
      throw new NotFoundException(`Département introuvable (id: ${departementId})`);
    }
  }
}
