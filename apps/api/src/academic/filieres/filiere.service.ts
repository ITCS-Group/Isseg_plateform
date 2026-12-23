import { ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { AuditService } from '../../common/audit/audit.service';
import { PrismaService } from '../../database/prisma/prisma.service';
import { detailsModification, metaPagination } from '../academic.helpers';
import { ROLES_LECTURE_SANS_PERIMETRE_REFERENTIELS } from '../academic.roles';
import { PerimetreService } from '../perimetre/perimetre.service';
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
  sectionId: true,
  createdAt: true,
  updatedAt: true,
  departement: { select: { code: true, nom: true } },
  section: { select: { code: true, libelle: true } },
} satisfies Prisma.FiliereSelect;

type FiliereRow = Prisma.FiliereGetPayload<{ select: typeof FILIERE_SELECT }>;

// ────────────────────────────────────────────────────────────────────────────

/**
 * Référentiel des filières (P0-04).
 *
 * Une filière peut être rattachée à un département (relation facultative en
 * base) et, depuis B-03, à une section académique de ce même département
 * (facultatif). Elle ne peut pas être supprimée tant que des classes y sont
 * rattachées (409).
 *
 * Lecture filtrée par périmètre (B-03) : un CHEF_DEPARTEMENT ne voit que les
 * filières de son département ou de ses sections ; une autre filière répond
 * 404.
 */
@Injectable()
export class FiliereService {
  private readonly logger = new Logger(FiliereService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly perimetres: PerimetreService,
  ) {}

  // ── Lecture ───────────────────────────────────────────────────────────────

  async findAll(
    query: ListFiliereQueryDto,
    user: Pick<AuthenticatedUser, 'id' | 'roles'>,
  ): Promise<PaginatedFiliereResponseDto> {
    const restriction = await this.restriction(user);
    const where: Prisma.FiliereWhereInput = {
      departementId: query.departementId,
      sectionId: query.sectionId,
      ...(query.q
        ? {
            OR: [
              { code: { contains: query.q, mode: 'insensitive' } },
              { nom: { contains: query.q, mode: 'insensitive' } },
            ],
          }
        : {}),
      ...(restriction && { AND: [restriction] }),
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

  async findOne(
    id: string,
    user: Pick<AuthenticatedUser, 'id' | 'roles'>,
  ): Promise<FiliereResponseDto> {
    return this.findRowOrThrow(id, await this.restriction(user));
  }

  // ── Création ──────────────────────────────────────────────────────────────

  async create(dto: CreateFiliereDto, actorId: string): Promise<FiliereResponseDto> {
    await this.assertCodeLibre(dto.code);
    if (dto.departementId) await this.assertDepartementExiste(dto.departementId);
    if (dto.sectionId) await this.assertSectionCoherente(dto.sectionId, dto.departementId ?? null);

    const filiere = await this.prisma.$transaction(async (tx) => {
      const creee = await tx.filiere.create({
        data: {
          code: dto.code,
          nom: dto.nom,
          description: dto.description ?? null,
          departementId: dto.departementId ?? null,
          sectionId: dto.sectionId ?? null,
        },
        select: FILIERE_SELECT,
      });

      await this.audit.record(tx, {
        action: 'CREATE',
        entity: 'Filiere',
        entityId: creee.id,
        actorId,
        details: {
          code: creee.code,
          nom: creee.nom,
          departementId: creee.departementId,
          sectionId: creee.sectionId,
        },
      });

      return creee;
    });

    this.logger.log(`Filière créée : ${filiere.code}`);
    return filiere;
  }

  // ── Mise à jour ───────────────────────────────────────────────────────────

  async update(id: string, dto: UpdateFiliereDto, actorId: string): Promise<FiliereResponseDto> {
    const avant = await this.findRowOrThrow(id, null);

    if (dto.code !== undefined) await this.assertCodeLibre(dto.code, id);
    if (dto.departementId) await this.assertDepartementExiste(dto.departementId);

    // Cohérence section ↔ département, contrôlée dès que l'un des deux change.
    const sectionApres = dto.sectionId !== undefined ? dto.sectionId : avant.sectionId;
    const departementApres =
      dto.departementId !== undefined ? dto.departementId : avant.departementId;
    if (sectionApres && (dto.sectionId !== undefined || dto.departementId !== undefined)) {
      await this.assertSectionCoherente(sectionApres, departementApres, {
        verifierActive: dto.sectionId !== undefined && dto.sectionId !== avant.sectionId,
      });
    }

    const filiere = await this.prisma.$transaction(async (tx) => {
      const modifiee = await tx.filiere.update({
        where: { id },
        data: {
          code: dto.code,
          nom: dto.nom,
          description: dto.description,
          departementId: dto.departementId,
          sectionId: dto.sectionId,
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

  /** Restriction Prisma de l'appelant ; `null` = aucune (lecture complète). */
  private async restriction(
    user: Pick<AuthenticatedUser, 'id' | 'roles'>,
  ): Promise<Prisma.FiliereWhereInput | null> {
    const perimetre = await this.perimetres.pour(user, ROLES_LECTURE_SANS_PERIMETRE_REFERENTIELS);
    return perimetre === null ? null : { id: { in: perimetre.filiereIds } };
  }

  /** Hors périmètre ou inexistante : même 404, l'existence n'est pas révélée. */
  private async findRowOrThrow(
    id: string,
    restriction: Prisma.FiliereWhereInput | null,
  ): Promise<FiliereRow> {
    const filiere = await this.prisma.filiere.findUnique({
      where: { id, ...(restriction && { AND: [restriction] }) },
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

  /**
   * Une filière rattachée à une section appartient au même département que
   * cette section (B-03) ; une section désactivée ne reçoit pas de nouvelle
   * filière. L'arborescence réelle n'étant pas validée, c'est la seule règle
   * imposée.
   */
  private async assertSectionCoherente(
    sectionId: string,
    departementId: string | null,
    options: { verifierActive: boolean } = { verifierActive: true },
  ): Promise<void> {
    const section = await this.prisma.sectionAcademique.findUnique({
      where: { id: sectionId },
      select: { departementId: true, actif: true },
    });
    if (!section) throw new NotFoundException(`Section académique introuvable (id: ${sectionId})`);
    if (options.verifierActive && !section.actif) {
      throw new ConflictException('Section académique désactivée : aucune filière ne peut y être rattachée');
    }
    if (section.departementId !== departementId) {
      throw new ConflictException(
        'La filière et sa section doivent appartenir au même département ' +
          '(indiquer le département de la section dans departementId)',
      );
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
