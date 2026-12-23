import { ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { AuditService } from '../../common/audit/audit.service';
import { PrismaService } from '../../database/prisma/prisma.service';
import { detailsModification, metaPagination } from '../academic.helpers';
import { ROLES_LECTURE_SANS_PERIMETRE_REFERENTIELS } from '../academic.roles';
import { PerimetreService } from '../perimetre/perimetre.service';
import { CreateSectionAcademiqueDto } from './dto/create-section-academique.dto';
import { ListSectionAcademiqueQueryDto } from './dto/list-section-academique-query.dto';
import {
  PaginatedSectionAcademiqueResponseDto,
  SectionAcademiqueResponseDto,
} from './dto/section-academique.response.dto';
import { UpdateSectionAcademiqueDto } from './dto/update-section-academique.dto';

// ── Sélection Prisma ─────────────────────────────────────────────────────────

const SECTION_SELECT = {
  id: true,
  code: true,
  libelle: true,
  departementId: true,
  operationnelle: true,
  chefSectionId: true,
  actif: true,
  createdAt: true,
  updatedAt: true,
  departement: { select: { id: true, code: true, nom: true } },
  chefSection: { select: { id: true, utilisateur: { select: { nom: true, prenom: true } } } },
} satisfies Prisma.SectionAcademiqueSelect;

type SectionRow = Prisma.SectionAcademiqueGetPayload<{ select: typeof SECTION_SELECT }>;

type Appelant = Pick<AuthenticatedUser, 'id' | 'roles'>;

/** Réponse construite champ par champ (aucun champ Prisma non prévu ne fuit). */
function versReponse(row: SectionRow): SectionAcademiqueResponseDto {
  return {
    id: row.id,
    code: row.code,
    libelle: row.libelle,
    departement: { id: row.departement.id, code: row.departement.code, nom: row.departement.nom },
    operationnelle: row.operationnelle,
    chefSection: row.chefSection
      ? {
          id: row.chefSection.id,
          nom: row.chefSection.utilisateur.nom,
          prenom: row.chefSection.utilisateur.prenom,
        }
      : null,
    actif: row.actif,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

// ────────────────────────────────────────────────────────────────────────────

/**
 * Sections académiques (chantier B-03) : niveau département → section →
 * filière.
 *
 * Règles :
 * - écriture réservée à `ADMIN` et `DGA_ETUDES`, lecture élargie (contrôlées
 *   par le contrôleur, voir `academic.roles.ts`) ;
 * - lecture filtrée par le périmètre de l'appelant (`PerimetreService`) :
 *   CHEF_DEPARTEMENT, CHEF_SECTION et SECRETAIRE_DEPARTEMENT ne voient que
 *   leurs sections ; une section hors périmètre répond 404 ;
 * - code unique (409), contrôlé avant l'écriture puis garanti par la
 *   contrainte d'unicité (violation concurrente P2002 traduite en 409) ;
 * - aucune suppression physique : désactivation par `actif = false` ;
 * - le chef de section est une fiche du personnel active, désignée sur une
 *   section active ;
 * - chaque création ou modification est journalisée dans la même
 *   transaction, la modification avec l'avant et l'après.
 *
 * Aucune règle d'arborescence n'est imposée au-delà du rattachement à un
 * département : l'arborescence réelle reste à valider avec l'ISSEG.
 */
@Injectable()
export class SectionAcademiqueService {
  private readonly logger = new Logger(SectionAcademiqueService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly perimetres: PerimetreService,
  ) {}

  // ── Lecture ───────────────────────────────────────────────────────────────

  async findAll(
    query: ListSectionAcademiqueQueryDto,
    user: Appelant,
  ): Promise<PaginatedSectionAcademiqueResponseDto> {
    const restriction = await this.restriction(user);

    const where: Prisma.SectionAcademiqueWhereInput = {
      departementId: query.departementId,
      operationnelle: query.operationnelle,
      actif: query.actif,
      ...(query.q && {
        OR: [
          { code: { contains: query.q, mode: 'insensitive' } },
          { libelle: { contains: query.q, mode: 'insensitive' } },
        ],
      }),
      ...(restriction && { AND: [restriction] }),
    };

    const [rows, total] = await Promise.all([
      this.prisma.sectionAcademique.findMany({
        where,
        select: SECTION_SELECT,
        orderBy: [{ code: 'asc' }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.sectionAcademique.count({ where }),
    ]);

    return { data: rows.map(versReponse), meta: metaPagination(total, query.page, query.limit) };
  }

  async findOne(id: string, user: Appelant): Promise<SectionAcademiqueResponseDto> {
    return versReponse(await this.findRowOrThrow(id, await this.restriction(user)));
  }

  // ── Création ──────────────────────────────────────────────────────────────

  async create(
    dto: CreateSectionAcademiqueDto,
    actorId: string,
  ): Promise<SectionAcademiqueResponseDto> {
    await this.assertCodeLibre(dto.code);
    await this.assertDepartementExiste(dto.departementId);

    try {
      const section = await this.prisma.$transaction(async (tx) => {
        const creee = await tx.sectionAcademique.create({
          data: {
            code: dto.code,
            libelle: dto.libelle,
            departementId: dto.departementId,
            operationnelle: dto.operationnelle ?? true,
          },
          select: SECTION_SELECT,
        });

        await this.audit.record(tx, {
          action: 'CREATE',
          entity: 'SectionAcademique',
          entityId: creee.id,
          actorId,
          details: {
            code: creee.code,
            libelle: creee.libelle,
            departementId: creee.departementId,
            operationnelle: creee.operationnelle,
          },
        });

        return creee;
      });

      this.logger.log(`Section académique créée : ${section.code}`);
      return versReponse(section);
    } catch (error) {
      throw this.traduireConflit(error, dto.code);
    }
  }

  // ── Mise à jour (désactivation comprise) ──────────────────────────────────

  async update(
    id: string,
    dto: UpdateSectionAcademiqueDto,
    actorId: string,
  ): Promise<SectionAcademiqueResponseDto> {
    const avant = await this.findRowOrThrow(id, null);

    const modifications = {
      code: dto.code,
      libelle: dto.libelle,
      departementId: dto.departementId,
      operationnelle: dto.operationnelle,
      actif: dto.actif,
    };
    const details = detailsModification(avant, modifications);

    // Corps vide : rien à écrire, donc rien à journaliser.
    if (details.champsModifies.length === 0) return versReponse(avant);

    if (dto.code !== undefined && dto.code !== avant.code) await this.assertCodeLibre(dto.code, id);
    if (dto.departementId !== undefined && dto.departementId !== avant.departementId) {
      await this.assertDepartementExiste(dto.departementId);
      await this.assertSansFiliere(id);
    }

    try {
      return await this.prisma.$transaction(async (tx) => {
        const modifiee = await tx.sectionAcademique.update({
          where: { id },
          data: modifications,
          select: SECTION_SELECT,
        });

        await this.audit.record(tx, {
          action: 'UPDATE',
          entity: 'SectionAcademique',
          entityId: id,
          actorId,
          details: { ...operationActivation(avant.actif, dto.actif), ...details },
        });

        return versReponse(modifiee);
      });
    } catch (error) {
      throw this.traduireConflit(error, dto.code ?? avant.code);
    }
  }

  // ── Chef de section ───────────────────────────────────────────────────────

  /**
   * Désigne (ou remplace) le chef de section. Le contrôle de la fiche et
   * l'écriture partagent la même transaction : une fiche désactivée entre les
   * deux ne peut pas être désignée.
   */
  async designerChef(
    id: string,
    personnelId: string,
    actorId: string,
  ): Promise<SectionAcademiqueResponseDto> {
    return this.prisma.$transaction(async (tx) => {
      const avant = await tx.sectionAcademique.findUnique({ where: { id }, select: SECTION_SELECT });
      if (!avant) throw this.introuvable(id);
      if (!avant.actif) {
        throw new ConflictException('Section désactivée : aucun chef ne peut y être désigné');
      }

      const personnel = await tx.personnel.findUnique({
        where: { id: personnelId },
        select: { id: true, actif: true },
      });
      if (!personnel) {
        throw new NotFoundException(`Fiche du personnel introuvable (id: ${personnelId})`);
      }
      if (!personnel.actif) {
        throw new ConflictException(
          'Fiche du personnel désactivée : elle ne peut pas être désignée chef de section',
        );
      }

      if (avant.chefSectionId === personnelId) return versReponse(avant);

      const modifiee = await tx.sectionAcademique.update({
        where: { id },
        data: { chefSectionId: personnelId },
        select: SECTION_SELECT,
      });

      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'SectionAcademique',
        entityId: id,
        actorId,
        details: {
          operation: 'DESIGNATION_CHEF_SECTION',
          ...detailsModification(avant, { chefSectionId: personnelId }),
        },
      });

      return versReponse(modifiee);
    });
  }

  /** Retire le chef de section ; sans effet (ni audit) si la section n'en a pas. */
  async retirerChef(id: string, actorId: string): Promise<SectionAcademiqueResponseDto> {
    return this.prisma.$transaction(async (tx) => {
      const avant = await tx.sectionAcademique.findUnique({ where: { id }, select: SECTION_SELECT });
      if (!avant) throw this.introuvable(id);
      if (avant.chefSectionId === null) return versReponse(avant);

      const modifiee = await tx.sectionAcademique.update({
        where: { id },
        data: { chefSectionId: null },
        select: SECTION_SELECT,
      });

      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'SectionAcademique',
        entityId: id,
        actorId,
        details: {
          operation: 'RETRAIT_CHEF_SECTION',
          champsModifies: ['chefSectionId'],
          avant: { chefSectionId: avant.chefSectionId },
          apres: { chefSectionId: null },
        },
      });

      return versReponse(modifiee);
    });
  }

  // ── Helpers privés ────────────────────────────────────────────────────────

  /** Restriction Prisma de l'appelant ; `null` = aucune (lecture complète). */
  private async restriction(user: Appelant): Promise<Prisma.SectionAcademiqueWhereInput | null> {
    const perimetre = await this.perimetres.pour(user, ROLES_LECTURE_SANS_PERIMETRE_REFERENTIELS);
    return perimetre === null ? null : { id: { in: perimetre.sectionIds } };
  }

  private async findRowOrThrow(
    id: string,
    restriction: Prisma.SectionAcademiqueWhereInput | null,
  ): Promise<SectionRow> {
    const section = await this.prisma.sectionAcademique.findUnique({
      where: { id, ...(restriction && { AND: [restriction] }) },
      select: SECTION_SELECT,
    });
    // Hors périmètre ou inexistante : même 404, l'existence n'est pas révélée.
    if (!section) throw this.introuvable(id);
    return section;
  }

  private introuvable(id: string): NotFoundException {
    return new NotFoundException(`Section académique introuvable (id: ${id})`);
  }

  private async assertCodeLibre(code: string, excludeId?: string): Promise<void> {
    const existante = await this.prisma.sectionAcademique.findUnique({
      where: { code },
      select: { id: true },
    });
    if (existante && existante.id !== excludeId) {
      throw new ConflictException(`Le code de section "${code}" est déjà utilisé`);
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

  /**
   * Une filière rattachée à une section appartient au même département
   * qu'elle : changer le département d'une section qui porte des filières les
   * rendrait incohérentes.
   */
  private async assertSansFiliere(id: string): Promise<void> {
    const filieres = await this.prisma.filiere.count({ where: { sectionId: id } });
    if (filieres > 0) {
      throw new ConflictException(
        `Impossible de changer de département : ${filieres} filière(s) sont rattachées à cette section`,
      );
    }
  }

  private traduireConflit(error: unknown, code: string): unknown {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return new ConflictException(`Le code de section "${code}" est déjà utilisé`);
    }
    return error;
  }
}

/**
 * Qualifie un changement d'état dans l'audit, pour retrouver d'un coup d'œil
 * quand et par qui une section a été désactivée ou réactivée.
 */
function operationActivation(
  actifAvant: boolean,
  actifDemande: boolean | undefined,
): { operation?: 'DESACTIVATION' | 'REACTIVATION' } {
  if (actifDemande === false && actifAvant) return { operation: 'DESACTIVATION' };
  if (actifDemande === true && !actifAvant) return { operation: 'REACTIVATION' };
  return {};
}
