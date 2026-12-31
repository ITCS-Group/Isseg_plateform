import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { metaPagination } from '../academic/academic.helpers';
import { AuditService } from '../common/audit/audit.service';
import type { PaginationDto } from '../common/dto/pagination.dto';
import { PrismaService } from '../database/prisma/prisma.service';
import type {
  CreerRegistreDto,
  ModifierRegistreDto,
  PaginatedRegistreResponseDto,
  RegistreResponseDto,
} from './dto/registre.dto';

const REGISTRE_SELECT = {
  id: true,
  code: true,
  libelle: true,
  prefixe: true,
  chiffres: true,
  actif: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.RegistreNumerotationSelect;

/** Chiffres de la séquence par défaut (hypothèse V1, voir `numerotation.ts`). */
export const CHIFFRES_PAR_DEFAUT = 5;

/**
 * Registres de numérotation (chantier B-06a), administrés par `ADMIN`.
 * Pas de suppression : un registre utilisé fait partie de la preuve des
 * numéros qu'il a émis ; on le désactive.
 */
@Injectable()
export class RegistresService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async findAll(query: PaginationDto): Promise<PaginatedRegistreResponseDto> {
    const [rows, total] = await Promise.all([
      this.prisma.registreNumerotation.findMany({
        select: REGISTRE_SELECT,
        orderBy: [{ code: 'asc' }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.registreNumerotation.count(),
    ]);
    return { data: rows, meta: metaPagination(total, query.page, query.limit) };
  }

  /**
   * Code déjà pris : 409 par le filtre global (contrainte d'unicité).
   * Préfixe déjà pris : 409 ici, même si l'autre registre est inactif, car deux
   * registres de même préfixe délivreraient les mêmes numéros. Pas de contrainte
   * en base : des registres créés avant ce contrôle peuvent partager un préfixe.
   */
  async creer(dto: CreerRegistreDto, actorId: string): Promise<RegistreResponseDto> {
    return this.prisma.$transaction(
      async (tx) => {
        // Verrou sur le préfixe : deux créations simultanées ne passent pas toutes les deux.
        await tx.$executeRaw`
          SELECT pg_advisory_xact_lock(hashtextextended(${`registre-prefixe:${dto.prefixe}`}, 0))`;
        const existant = await tx.registreNumerotation.findFirst({
          where: { prefixe: dto.prefixe, code: { not: dto.code } },
          select: { code: true },
        });
        if (existant) {
          throw new ConflictException(
            `Préfixe ${dto.prefixe} déjà utilisé par le registre ${existant.code}`,
          );
        }
        const cree = await tx.registreNumerotation.create({
          data: {
            code: dto.code,
            libelle: dto.libelle.trim(),
            prefixe: dto.prefixe,
            chiffres: dto.chiffres ?? CHIFFRES_PAR_DEFAUT,
          },
          select: REGISTRE_SELECT,
        });
        await this.audit.record(tx, {
          action: 'CREATE',
          entity: 'RegistreNumerotation',
          entityId: cree.id,
          actorId,
          details: { code: cree.code, prefixe: cree.prefixe, chiffres: cree.chiffres },
        });
        return cree;
      },
      { timeout: 10_000, maxWait: 5_000 },
    );
  }

  async modifier(id: string, dto: ModifierRegistreDto, actorId: string): Promise<RegistreResponseDto> {
    if (dto.libelle === undefined && dto.actif === undefined) {
      throw new BadRequestException('Rien à modifier (libelle ou actif attendu)');
    }
    return this.prisma.$transaction(
      async (tx) => {
        const avant = await tx.registreNumerotation.findUnique({
          where: { id },
          select: { libelle: true, actif: true },
        });
        if (!avant) throw new NotFoundException(`Registre ${id} introuvable`);

        const apres = await tx.registreNumerotation.update({
          where: { id },
          data: { libelle: dto.libelle?.trim(), actif: dto.actif },
          select: REGISTRE_SELECT,
        });
        await this.audit.record(tx, {
          action: 'UPDATE',
          entity: 'RegistreNumerotation',
          entityId: id,
          actorId,
          details: {
            avant: { libelle: avant.libelle, actif: avant.actif },
            apres: { libelle: apres.libelle, actif: apres.actif },
          },
        });
        return apres;
      },
      { timeout: 10_000, maxWait: 5_000 },
    );
  }
}
