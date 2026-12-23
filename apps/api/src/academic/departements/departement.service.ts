import { ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { AuditService } from '../../common/audit/audit.service';
import { PrismaService } from '../../database/prisma/prisma.service';
import { detailsModification, metaPagination } from '../academic.helpers';
import { ROLES_LECTURE_SANS_PERIMETRE_REFERENTIELS } from '../academic.roles';
import { PerimetreService } from '../perimetre/perimetre.service';
import { CreateDepartementDto } from './dto/create-departement.dto';
import {
  DepartementResponseDto,
  PaginatedDepartementResponseDto,
} from './dto/departement.response.dto';
import { ListDepartementQueryDto } from './dto/list-departement-query.dto';
import { UpdateDepartementDto } from './dto/update-departement.dto';

// ── Sélection Prisma ─────────────────────────────────────────────────────────

const DEPARTEMENT_SELECT = {
  id: true,
  code: true,
  nom: true,
  description: true,
  directeurId: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.DepartementSelect;

type DepartementRow = Prisma.DepartementGetPayload<{ select: typeof DEPARTEMENT_SELECT }>;

// ────────────────────────────────────────────────────────────────────────────

/**
 * Référentiel des départements (P0-04).
 *
 * Écriture réservée à `ADMIN` (contrôlée par le contrôleur). Un département
 * encore référencé — filières rattachées ou personnels affectés — ne peut pas
 * être supprimé : on refuse en 409 plutôt que de laisser des rattachements
 * orphelins.
 *
 * Lecture filtrée par périmètre (B-03) : un CHEF_DEPARTEMENT ne voit que le
 * département qu'il dirige ; un autre département répond 404.
 */
@Injectable()
export class DepartementService {
  private readonly logger = new Logger(DepartementService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly perimetres: PerimetreService,
  ) {}

  // ── Lecture ───────────────────────────────────────────────────────────────

  async findAll(
    query: ListDepartementQueryDto,
    user: Pick<AuthenticatedUser, 'id' | 'roles'>,
  ): Promise<PaginatedDepartementResponseDto> {
    const restriction = await this.restriction(user);
    const where: Prisma.DepartementWhereInput = {
      ...(query.q && {
        OR: [
          { code: { contains: query.q, mode: 'insensitive' } },
          { nom: { contains: query.q, mode: 'insensitive' } },
        ],
      }),
      ...(restriction && { AND: [restriction] }),
    };

    const [rows, total] = await Promise.all([
      this.prisma.departement.findMany({
        where,
        select: DEPARTEMENT_SELECT,
        orderBy: { code: 'asc' },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.departement.count({ where }),
    ]);

    return { data: rows, meta: metaPagination(total, query.page, query.limit) };
  }

  async findOne(
    id: string,
    user: Pick<AuthenticatedUser, 'id' | 'roles'>,
  ): Promise<DepartementResponseDto> {
    return this.findRowOrThrow(id, await this.restriction(user));
  }

  // ── Création ──────────────────────────────────────────────────────────────

  async create(dto: CreateDepartementDto, actorId: string): Promise<DepartementResponseDto> {
    await this.assertCodeLibre(dto.code);
    if (dto.directeurId) await this.assertDirecteurDisponible(dto.directeurId);

    const departement = await this.prisma.$transaction(async (tx) => {
      const cree = await tx.departement.create({
        data: {
          code: dto.code,
          nom: dto.nom,
          description: dto.description,
          directeurId: dto.directeurId ?? null,
        },
        select: DEPARTEMENT_SELECT,
      });

      await this.audit.record(tx, {
        action: 'CREATE',
        entity: 'Departement',
        entityId: cree.id,
        actorId,
        details: { code: cree.code, nom: cree.nom, directeurId: cree.directeurId },
      });

      return cree;
    });

    this.logger.log(`Département créé : ${departement.code}`);
    return departement;
  }

  // ── Mise à jour ───────────────────────────────────────────────────────────

  async update(
    id: string,
    dto: UpdateDepartementDto,
    actorId: string,
  ): Promise<DepartementResponseDto> {
    const avant = await this.findRowOrThrow(id, null);

    if (dto.code !== undefined) await this.assertCodeLibre(dto.code, id);
    if (dto.directeurId) await this.assertDirecteurDisponible(dto.directeurId, id);

    const departement = await this.prisma.$transaction(async (tx) => {
      const modifie = await tx.departement.update({
        where: { id },
        data: {
          code: dto.code,
          nom: dto.nom,
          description: dto.description,
          directeurId: dto.directeurId,
        },
        select: DEPARTEMENT_SELECT,
      });

      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'Departement',
        entityId: id,
        actorId,
        details: detailsModification(avant, { ...dto }),
      });

      return modifie;
    });

    return departement;
  }

  // ── Suppression ───────────────────────────────────────────────────────────

  async remove(id: string, actorId: string): Promise<void> {
    // Code capturé AVANT la suppression : l'audit ne relit jamais une ligne effacée.
    const departement = await this.prisma.departement.findUnique({
      where: { id },
      select: {
        code: true,
        nom: true,
        _count: { select: { filieres: true, personnels: true, sections: true } },
      },
    });
    if (!departement) throw new NotFoundException(`Département introuvable (id: ${id})`);

    const { filieres, personnels, sections } = departement._count;
    if (filieres > 0 || personnels > 0 || sections > 0) {
      throw new ConflictException(
        `Impossible de supprimer : ce département est encore référencé ` +
          `(${filieres} filière(s), ${personnels} personnel(s), ${sections} section(s))`,
      );
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.departement.delete({ where: { id } });

      await this.audit.record(tx, {
        action: 'DELETE',
        entity: 'Departement',
        entityId: id,
        actorId,
        details: { code: departement.code, nom: departement.nom },
      });
    });

    this.logger.log(`Département supprimé : ${departement.code}`);
  }

  // ── Helpers privés ────────────────────────────────────────────────────────

  /** Restriction Prisma de l'appelant ; `null` = aucune (lecture complète). */
  private async restriction(
    user: Pick<AuthenticatedUser, 'id' | 'roles'>,
  ): Promise<Prisma.DepartementWhereInput | null> {
    const perimetre = await this.perimetres.pour(user, ROLES_LECTURE_SANS_PERIMETRE_REFERENTIELS);
    return perimetre === null ? null : { id: { in: perimetre.departementIds } };
  }

  /** Hors périmètre ou inexistant : même 404, l'existence n'est pas révélée. */
  private async findRowOrThrow(
    id: string,
    restriction: Prisma.DepartementWhereInput | null,
  ): Promise<DepartementRow> {
    const departement = await this.prisma.departement.findUnique({
      where: { id, ...(restriction && { AND: [restriction] }) },
      select: DEPARTEMENT_SELECT,
    });
    if (!departement) throw new NotFoundException(`Département introuvable (id: ${id})`);
    return departement;
  }

  private async assertCodeLibre(code: string, excludeId?: string): Promise<void> {
    const existant = await this.prisma.departement.findUnique({
      where: { code },
      select: { id: true },
    });
    if (existant && existant.id !== excludeId) {
      throw new ConflictException(`Le code de département "${code}" est déjà utilisé`);
    }
  }

  /**
   * Le directeur doit être un Personnel existant qui ne dirige pas déjà un
   * autre département (`directeurId` est unique en base).
   */
  private async assertDirecteurDisponible(directeurId: string, excludeId?: string): Promise<void> {
    const personnel = await this.prisma.personnel.findUnique({
      where: { id: directeurId },
      select: { id: true },
    });
    if (!personnel) throw new NotFoundException(`Personnel introuvable (id: ${directeurId})`);

    const dejaDirecteur = await this.prisma.departement.findUnique({
      where: { directeurId },
      select: { id: true, code: true },
    });
    if (dejaDirecteur && dejaDirecteur.id !== excludeId) {
      throw new ConflictException(
        `Ce personnel dirige déjà le département "${dejaDirecteur.code}"`,
      );
    }
  }
}
