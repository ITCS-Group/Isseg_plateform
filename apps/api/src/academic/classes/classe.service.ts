import { ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import { PrismaService } from '../../database/prisma/prisma.service';
import { detailsModification, metaPagination } from '../academic.helpers';
import { ClasseResponseDto, PaginatedClasseResponseDto } from './dto/classe.response.dto';
import { CreateClasseDto } from './dto/create-classe.dto';
import { ListClasseQueryDto } from './dto/list-classe-query.dto';
import { UpdateClasseDto } from './dto/update-classe.dto';

// ── Sélection Prisma ─────────────────────────────────────────────────────────

const CLASSE_SELECT = {
  id: true,
  codeClasse: true,
  libelle: true,
  niveau: true,
  filiereId: true,
  createdAt: true,
  updatedAt: true,
  filiere: { select: { code: true, nom: true } },
} satisfies Prisma.ClasseSelect;

type ClasseRow = Prisma.ClasseGetPayload<{ select: typeof CLASSE_SELECT }>;

// ────────────────────────────────────────────────────────────────────────────

/**
 * Référentiel des classes (P0-04).
 *
 * Une classe appartient obligatoirement à une filière. Elle ne peut pas être
 * supprimée tant qu'elle porte des inscriptions, des dossiers d'inscription ou
 * des cours (`CoursClasse`) : 409.
 */
@Injectable()
export class ClasseService {
  private readonly logger = new Logger(ClasseService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  // ── Lecture ───────────────────────────────────────────────────────────────

  async findAll(query: ListClasseQueryDto): Promise<PaginatedClasseResponseDto> {
    const where: Prisma.ClasseWhereInput = {
      filiereId: query.filiereId,
      niveau: query.niveau,
      ...(query.q
        ? {
            OR: [
              { codeClasse: { contains: query.q, mode: 'insensitive' } },
              { libelle: { contains: query.q, mode: 'insensitive' } },
            ],
          }
        : {}),
    };

    const [rows, total] = await Promise.all([
      this.prisma.classe.findMany({
        where,
        select: CLASSE_SELECT,
        orderBy: { codeClasse: 'asc' },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.classe.count({ where }),
    ]);

    return { data: rows, meta: metaPagination(total, query.page, query.limit) };
  }

  async findOne(id: string): Promise<ClasseResponseDto> {
    return this.findRowOrThrow(id);
  }

  // ── Création ──────────────────────────────────────────────────────────────

  async create(dto: CreateClasseDto, actorId: string): Promise<ClasseResponseDto> {
    await this.assertCodeLibre(dto.codeClasse);
    await this.assertFiliereExiste(dto.filiereId);

    const classe = await this.prisma.$transaction(async (tx) => {
      const creee = await tx.classe.create({
        data: {
          codeClasse: dto.codeClasse,
          libelle: dto.libelle,
          niveau: dto.niveau,
          filiereId: dto.filiereId,
        },
        select: CLASSE_SELECT,
      });

      await this.audit.record(tx, {
        action: 'CREATE',
        entity: 'Classe',
        entityId: creee.id,
        actorId,
        details: {
          codeClasse: creee.codeClasse,
          niveau: creee.niveau,
          filiereId: creee.filiereId,
        },
      });

      return creee;
    });

    this.logger.log(`Classe créée : ${classe.codeClasse}`);
    return classe;
  }

  // ── Mise à jour ───────────────────────────────────────────────────────────

  async update(id: string, dto: UpdateClasseDto, actorId: string): Promise<ClasseResponseDto> {
    const avant = await this.findRowOrThrow(id);

    if (dto.codeClasse !== undefined) await this.assertCodeLibre(dto.codeClasse, id);
    if (dto.filiereId !== undefined) await this.assertFiliereExiste(dto.filiereId);

    const classe = await this.prisma.$transaction(async (tx) => {
      const modifiee = await tx.classe.update({
        where: { id },
        data: {
          codeClasse: dto.codeClasse,
          libelle: dto.libelle,
          niveau: dto.niveau,
          filiereId: dto.filiereId,
        },
        select: CLASSE_SELECT,
      });

      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'Classe',
        entityId: id,
        actorId,
        details: detailsModification(avant, { ...dto }),
      });

      return modifiee;
    });

    return classe;
  }

  // ── Suppression ───────────────────────────────────────────────────────────

  async remove(id: string, actorId: string): Promise<void> {
    // Code capturé AVANT la suppression : l'audit ne relit jamais une ligne effacée.
    const classe = await this.prisma.classe.findUnique({
      where: { id },
      select: {
        codeClasse: true,
        _count: {
          select: { inscriptions: true, dossiersInscription: true, coursScenarises: true },
        },
      },
    });
    if (!classe) throw new NotFoundException(`Classe introuvable (id: ${id})`);

    const { inscriptions, dossiersInscription, coursScenarises } = classe._count;
    if (inscriptions > 0 || dossiersInscription > 0 || coursScenarises > 0) {
      throw new ConflictException(
        `Impossible de supprimer : cette classe est encore référencée ` +
          `(${inscriptions} inscription(s), ${dossiersInscription} dossier(s) d'inscription, ` +
          `${coursScenarises} cours)`,
      );
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.classe.delete({ where: { id } });

      await this.audit.record(tx, {
        action: 'DELETE',
        entity: 'Classe',
        entityId: id,
        actorId,
        details: { codeClasse: classe.codeClasse },
      });
    });

    this.logger.log(`Classe supprimée : ${classe.codeClasse}`);
  }

  // ── Helpers privés ────────────────────────────────────────────────────────

  private async findRowOrThrow(id: string): Promise<ClasseRow> {
    const classe = await this.prisma.classe.findUnique({ where: { id }, select: CLASSE_SELECT });
    if (!classe) throw new NotFoundException(`Classe introuvable (id: ${id})`);
    return classe;
  }

  private async assertCodeLibre(codeClasse: string, excludeId?: string): Promise<void> {
    const existante = await this.prisma.classe.findUnique({
      where: { codeClasse },
      select: { id: true },
    });
    if (existante && existante.id !== excludeId) {
      throw new ConflictException(`Le code de classe "${codeClasse}" est déjà utilisé`);
    }
  }

  private async assertFiliereExiste(filiereId: string): Promise<void> {
    const filiere = await this.prisma.filiere.findUnique({
      where: { id: filiereId },
      select: { id: true },
    });
    if (!filiere) throw new NotFoundException(`Filière introuvable (id: ${filiereId})`);
  }
}
