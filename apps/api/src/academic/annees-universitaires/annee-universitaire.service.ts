import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import { PrismaService } from '../../database/prisma/prisma.service';
import { detailsModification, metaPagination } from '../academic.helpers';
import {
  AnneeUniversitaireResponseDto,
  PaginatedAnneeUniversitaireResponseDto,
} from './dto/annee-universitaire.response.dto';
import { CreateAnneeUniversitaireDto } from './dto/create-annee-universitaire.dto';
import { ListAnneeUniversitaireQueryDto } from './dto/list-annee-universitaire-query.dto';
import { UpdateAnneeUniversitaireDto } from './dto/update-annee-universitaire.dto';

// ── Sélection Prisma ─────────────────────────────────────────────────────────

const ANNEE_SELECT = {
  id: true,
  libelle: true,
  dateDebut: true,
  dateFin: true,
  estActive: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.AnneeUniversitaireSelect;

type AnneeRow = Prisma.AnneeUniversitaireGetPayload<{ select: typeof ANNEE_SELECT }>;

// ────────────────────────────────────────────────────────────────────────────

/**
 * Référentiel des années universitaires (P0-04).
 *
 * Règles :
 * - la date de fin est strictement postérieure à la date de début (400) ;
 * - une année est toujours créée inactive ; `estActive` n'est modifiable que
 *   par `activer()` ;
 * - suppression refusée (409) pour l'année active ou pour une année portant des
 *   inscriptions, frais de scolarité, dossiers d'inscription ou abandons.
 *
 * Unicité de l'année active : le schéma ne porte aucune contrainte en base
 * (pas d'index unique partiel sur `estActive`). Elle est garantie
 * applicativement par la transaction d'`activer()`, qui désactive toutes les
 * autres années puis active la cible dans le même `$transaction`, et par le
 * fait qu'aucune autre route ne peut écrire `estActive = true`.
 *
 * La transaction seule ne suffit pas face à deux activations concurrentes en
 * READ COMMITTED : chacune ne verrait pas l'année que l'autre est en train
 * d'activer, et les deux resteraient actives. `activer()` commence donc par
 * verrouiller toutes les lignes de la table (`SELECT … FOR UPDATE`, table de
 * quelques lignes) : la seconde activation attend la fin de la première, puis
 * ses requêtes suivantes voient son résultat et le défont proprement.
 */
@Injectable()
export class AnneeUniversitaireService {
  private readonly logger = new Logger(AnneeUniversitaireService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  // ── Lecture ───────────────────────────────────────────────────────────────

  async findAll(
    query: ListAnneeUniversitaireQueryDto,
  ): Promise<PaginatedAnneeUniversitaireResponseDto> {
    const where: Prisma.AnneeUniversitaireWhereInput = { estActive: query.estActive };

    const [rows, total] = await Promise.all([
      this.prisma.anneeUniversitaire.findMany({
        where,
        select: ANNEE_SELECT,
        orderBy: { dateDebut: 'desc' },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.anneeUniversitaire.count({ where }),
    ]);

    return { data: rows, meta: metaPagination(total, query.page, query.limit) };
  }

  async findOne(id: string): Promise<AnneeUniversitaireResponseDto> {
    return this.findRowOrThrow(id);
  }

  // ── Création ──────────────────────────────────────────────────────────────

  async create(
    dto: CreateAnneeUniversitaireDto,
    actorId: string,
  ): Promise<AnneeUniversitaireResponseDto> {
    const dateDebut = new Date(dto.dateDebut);
    const dateFin = new Date(dto.dateFin);
    this.assertPeriodeValide(dateDebut, dateFin);
    await this.assertLibelleLibre(dto.libelle);

    const annee = await this.prisma.$transaction(async (tx) => {
      const creee = await tx.anneeUniversitaire.create({
        data: { libelle: dto.libelle, dateDebut, dateFin, estActive: false },
        select: ANNEE_SELECT,
      });

      await this.audit.record(tx, {
        action: 'CREATE',
        entity: 'AnneeUniversitaire',
        entityId: creee.id,
        actorId,
        details: {
          libelle: creee.libelle,
          dateDebut: creee.dateDebut.toISOString(),
          dateFin: creee.dateFin.toISOString(),
        },
      });

      return creee;
    });

    this.logger.log(`Année universitaire créée : ${annee.libelle}`);
    return annee;
  }

  // ── Mise à jour ───────────────────────────────────────────────────────────

  async update(
    id: string,
    dto: UpdateAnneeUniversitaireDto,
    actorId: string,
  ): Promise<AnneeUniversitaireResponseDto> {
    const avant = await this.findRowOrThrow(id);

    const dateDebut = dto.dateDebut !== undefined ? new Date(dto.dateDebut) : undefined;
    const dateFin = dto.dateFin !== undefined ? new Date(dto.dateFin) : undefined;
    // La cohérence s'évalue sur la période résultante : une seule borne peut
    // être modifiée, l'autre est alors celle déjà en base.
    this.assertPeriodeValide(dateDebut ?? avant.dateDebut, dateFin ?? avant.dateFin);

    if (dto.libelle !== undefined) await this.assertLibelleLibre(dto.libelle, id);

    const modifications = { libelle: dto.libelle, dateDebut, dateFin };

    const annee = await this.prisma.$transaction(async (tx) => {
      const modifiee = await tx.anneeUniversitaire.update({
        where: { id },
        data: modifications,
        select: ANNEE_SELECT,
      });

      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'AnneeUniversitaire',
        entityId: id,
        actorId,
        details: detailsModification(avant, modifications),
      });

      return modifiee;
    });

    return annee;
  }

  // ── Activation ────────────────────────────────────────────────────────────

  /**
   * Active une année et désactive toutes les autres, atomiquement (voir le
   * commentaire de classe sur l'unicité de l'année active). Idempotent :
   * réactiver l'année déjà active ne change rien d'autre qu'une entrée d'audit.
   */
  async activer(id: string, actorId: string): Promise<AnneeUniversitaireResponseDto> {
    const avant = await this.findRowOrThrow(id);

    const annee = await this.prisma.$transaction(async (tx) => {
      // Sérialise les activations concurrentes (voir le commentaire de classe).
      await tx.$queryRaw`SELECT "id" FROM "AnneeUniversitaire" FOR UPDATE`;

      const aDesactiver = await tx.anneeUniversitaire.findMany({
        where: { estActive: true, id: { not: id } },
        select: { id: true },
      });
      const idsADesactiver = aDesactiver.map((a) => a.id);

      if (idsADesactiver.length > 0) {
        await tx.anneeUniversitaire.updateMany({
          where: { id: { in: idsADesactiver } },
          data: { estActive: false },
        });
      }

      const activee = await tx.anneeUniversitaire.update({
        where: { id },
        data: { estActive: true },
        select: ANNEE_SELECT,
      });

      // Une entrée par année désactivée : l'historique de chaque année répond
      // seul à « quand et par qui a-t-elle cessé d'être active ».
      for (const idDesactivee of idsADesactiver) {
        await this.audit.record(tx, {
          action: 'UPDATE',
          entity: 'AnneeUniversitaire',
          entityId: idDesactivee,
          actorId,
          details: {
            operation: 'DESACTIVATION',
            remplaceePar: id,
            avant: { estActive: true },
            apres: { estActive: false },
          },
        });
      }

      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'AnneeUniversitaire',
        entityId: id,
        actorId,
        details: {
          operation: 'ACTIVATION',
          libelle: activee.libelle,
          anneesDesactivees: idsADesactiver,
          avant: { estActive: avant.estActive },
          apres: { estActive: true },
        },
      });

      return activee;
    });

    this.logger.log(`Année universitaire active : ${annee.libelle}`);
    return annee;
  }

  // ── Suppression ───────────────────────────────────────────────────────────

  async remove(id: string, actorId: string): Promise<void> {
    // Libellé capturé AVANT la suppression : l'audit ne relit jamais une ligne effacée.
    const annee = await this.prisma.anneeUniversitaire.findUnique({
      where: { id },
      select: {
        libelle: true,
        estActive: true,
        _count: {
          select: {
            inscriptions: true,
            fraisScolarite: true,
            dossiersInscription: true,
            abandons: true,
          },
        },
      },
    });
    if (!annee) throw new NotFoundException(`Année universitaire introuvable (id: ${id})`);

    if (annee.estActive) {
      throw new ConflictException(
        'Impossible de supprimer l\'année universitaire active : activez d\'abord une autre année',
      );
    }

    const { inscriptions, fraisScolarite, dossiersInscription, abandons } = annee._count;
    if (inscriptions > 0 || fraisScolarite > 0 || dossiersInscription > 0 || abandons > 0) {
      throw new ConflictException(
        `Impossible de supprimer : cette année universitaire est encore référencée ` +
          `(${inscriptions} inscription(s), ${fraisScolarite} frais de scolarité, ` +
          `${dossiersInscription} dossier(s) d'inscription, ${abandons} abandon(s))`,
      );
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.anneeUniversitaire.delete({ where: { id } });

      await this.audit.record(tx, {
        action: 'DELETE',
        entity: 'AnneeUniversitaire',
        entityId: id,
        actorId,
        details: { libelle: annee.libelle },
      });
    });

    this.logger.log(`Année universitaire supprimée : ${annee.libelle}`);
  }

  // ── Helpers privés ────────────────────────────────────────────────────────

  private async findRowOrThrow(id: string): Promise<AnneeRow> {
    const annee = await this.prisma.anneeUniversitaire.findUnique({
      where: { id },
      select: ANNEE_SELECT,
    });
    if (!annee) throw new NotFoundException(`Année universitaire introuvable (id: ${id})`);
    return annee;
  }

  private assertPeriodeValide(dateDebut: Date, dateFin: Date): void {
    if (dateFin.getTime() <= dateDebut.getTime()) {
      throw new BadRequestException(
        'La date de fin doit être strictement postérieure à la date de début',
      );
    }
  }

  private async assertLibelleLibre(libelle: string, excludeId?: string): Promise<void> {
    const existante = await this.prisma.anneeUniversitaire.findUnique({
      where: { libelle },
      select: { id: true },
    });
    if (existante && existante.id !== excludeId) {
      throw new ConflictException(`L'année universitaire "${libelle}" existe déjà`);
    }
  }
}
