import { ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { detailsModification, metaPagination } from '../academic/academic.helpers';
import { AuditService } from '../common/audit/audit.service';
import { PrismaService } from '../database/prisma/prisma.service';
import { CreateLocalDto } from './dto/create-local.dto';
import { ListLocalQueryDto } from './dto/list-local-query.dto';
import { LocalResponseDto, PaginatedLocalResponseDto } from './dto/local.response.dto';
import { UpdateLocalDto } from './dto/update-local.dto';

// ── Sélection Prisma ─────────────────────────────────────────────────────────

const LOCAL_SELECT = {
  id: true,
  code: true,
  batiment: true,
  libelle: true,
  type: true,
  capacite: true,
  enChantier: true,
  actif: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.LocalSelect;

type LocalRow = Prisma.LocalGetPayload<{ select: typeof LOCAL_SELECT }>;

// ────────────────────────────────────────────────────────────────────────────

/**
 * Référentiel des locaux (chantier B-08), partagé par la maintenance des
 * bâtiments, les laboratoires et les salles de cours.
 *
 * Règles :
 * - écriture réservée à `ADMIN` (contrôlée par le contrôleur) ;
 * - code unique (409), contrôlé avant l'écriture puis garanti par la
 *   contrainte d'unicité, dont la violation concurrente est traduite en 409 ;
 * - aucune suppression physique : un local est désactivé (`actif = false`)
 *   par la mise à jour, pour conserver l'historique des interventions ;
 * - chaque création ou modification est journalisée dans la même transaction,
 *   la modification avec l'avant et l'après des champs fournis.
 */
@Injectable()
export class LocalService {
  private readonly logger = new Logger(LocalService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  // ── Lecture ───────────────────────────────────────────────────────────────

  async findAll(query: ListLocalQueryDto): Promise<PaginatedLocalResponseDto> {
    const where: Prisma.LocalWhereInput = {
      type: query.type,
      actif: query.actif,
      enChantier: query.enChantier,
      ...(query.batiment !== undefined && {
        batiment: { equals: query.batiment, mode: 'insensitive' },
      }),
      ...(query.q && {
        OR: [
          { code: { contains: query.q, mode: 'insensitive' } },
          { libelle: { contains: query.q, mode: 'insensitive' } },
          { batiment: { contains: query.q, mode: 'insensitive' } },
        ],
      }),
    };

    const [rows, total] = await Promise.all([
      this.prisma.local.findMany({
        where,
        select: LOCAL_SELECT,
        orderBy: [{ batiment: 'asc' }, { code: 'asc' }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.local.count({ where }),
    ]);

    return { data: rows, meta: metaPagination(total, query.page, query.limit) };
  }

  async findOne(id: string): Promise<LocalResponseDto> {
    return this.findRowOrThrow(id);
  }

  // ── Création ──────────────────────────────────────────────────────────────

  async create(dto: CreateLocalDto, actorId: string): Promise<LocalResponseDto> {
    await this.assertCodeLibre(dto.code);

    try {
      const local = await this.prisma.$transaction(async (tx) => {
        const cree = await tx.local.create({
          data: {
            code: dto.code,
            batiment: dto.batiment,
            libelle: dto.libelle,
            type: dto.type,
            capacite: dto.capacite ?? null,
            enChantier: dto.enChantier ?? false,
          },
          select: LOCAL_SELECT,
        });

        await this.audit.record(tx, {
          action: 'CREATE',
          entity: 'Local',
          entityId: cree.id,
          actorId,
          details: {
            code: cree.code,
            batiment: cree.batiment,
            libelle: cree.libelle,
            type: cree.type,
            capacite: cree.capacite,
            enChantier: cree.enChantier,
          },
        });

        return cree;
      });

      this.logger.log(`Local créé : ${local.code}`);
      return local;
    } catch (error) {
      throw this.traduireConflit(error, dto.code);
    }
  }

  // ── Mise à jour (désactivation comprise) ──────────────────────────────────

  async update(id: string, dto: UpdateLocalDto, actorId: string): Promise<LocalResponseDto> {
    const avant = await this.findRowOrThrow(id);

    const modifications = {
      code: dto.code,
      batiment: dto.batiment,
      libelle: dto.libelle,
      type: dto.type,
      capacite: dto.capacite,
      enChantier: dto.enChantier,
      actif: dto.actif,
    };
    const details = detailsModification(avant, modifications);

    // Corps vide : rien à écrire, donc rien à journaliser.
    if (details.champsModifies.length === 0) return avant;

    if (dto.code !== undefined && dto.code !== avant.code) {
      await this.assertCodeLibre(dto.code, id);
    }

    try {
      return await this.prisma.$transaction(async (tx) => {
        const modifie = await tx.local.update({
          where: { id },
          data: modifications,
          select: LOCAL_SELECT,
        });

        await this.audit.record(tx, {
          action: 'UPDATE',
          entity: 'Local',
          entityId: id,
          actorId,
          details: { ...this.operation(avant.actif, dto.actif), ...details },
        });

        return modifie;
      });
    } catch (error) {
      throw this.traduireConflit(error, dto.code ?? avant.code);
    }
  }

  // ── Helpers privés ────────────────────────────────────────────────────────

  private async findRowOrThrow(id: string): Promise<LocalRow> {
    const local = await this.prisma.local.findUnique({ where: { id }, select: LOCAL_SELECT });
    if (!local) throw new NotFoundException(`Local introuvable (id: ${id})`);
    return local;
  }

  private async assertCodeLibre(code: string, excludeId?: string): Promise<void> {
    const existant = await this.prisma.local.findUnique({
      where: { code },
      select: { id: true },
    });
    if (existant && existant.id !== excludeId) {
      throw new ConflictException(`Le code de local "${code}" est déjà utilisé`);
    }
  }

  /**
   * Qualifie un changement d'état dans l'audit, pour retrouver d'un coup
   * d'œil quand et par qui un local a été retiré ou remis en service.
   */
  private operation(
    actifAvant: boolean,
    actifDemande: boolean | undefined,
  ): { operation?: 'DESACTIVATION' | 'REACTIVATION' } {
    if (actifDemande === false && actifAvant) return { operation: 'DESACTIVATION' };
    if (actifDemande === true && !actifAvant) return { operation: 'REACTIVATION' };
    return {};
  }

  /**
   * Une violation d'unicité survenue malgré le contrôle préalable (deux
   * requêtes simultanées) devient un 409 explicite plutôt que le message
   * générique du filtre global.
   */
  private traduireConflit(error: unknown, code: string): unknown {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return new ConflictException(`Le code de local "${code}" est déjà utilisé`);
    }
    return error;
  }
}
