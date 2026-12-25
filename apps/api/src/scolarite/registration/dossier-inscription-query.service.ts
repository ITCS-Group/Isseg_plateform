import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, StatutDossier } from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import { PrismaService } from '../../database/prisma/prisma.service';
import type { DossierInscriptionDetailResponseDto } from './dto/dossier-inscription-detail.response.dto';
import { QueryDossierInscriptionDto } from './dto/query-dossier-inscription.dto';
import {
  DossierInscriptionListItemDto,
  PaginatedDossiersInscriptionResponseDto,
} from './dto/dossier-inscription.response.dto';
import { DossierInscriptionStatsResponseDto } from './dto/dossier-inscription-stats.response.dto';
import { etudiantsContenant } from '../etudiants/recherche-etudiants';

const DOSSIER_LIST_SELECT = {
  id: true,
  statutDossier: true,
  dateSoumission: true,
  etudiant: {
    select: {
      matriculeUnique: true,
      utilisateur: { select: { nom: true, prenom: true } },
    },
  },
  classe: {
    select: {
      libelle: true,
      filiere: { select: { nom: true } },
    },
  },
} satisfies Prisma.DossierInscriptionSelect;

const DOSSIER_DETAIL_SELECT = {
  id: true,
  statutDossier: true,
  typeDossier: true,
  version: true,
  dateSoumission: true,
  dateValidation: true,
  motifRejet: true,
  createdAt: true,
  etudiant: {
    select: {
      id: true,
      matriculeUnique: true,
      ine: true,
      dateNaissance: true,
      utilisateur: { select: { nom: true, prenom: true } },
    },
  },
  classe: { select: { id: true, libelle: true, niveau: true, filiere: { select: { nom: true } } } },
  anneeUniversitaire: { select: { id: true, libelle: true } },
  history: {
    select: {
      fromStatus: true,
      toStatus: true,
      changedAt: true,
      comment: true,
      author: { select: { nom: true, prenom: true } },
    },
    orderBy: [{ changedAt: 'asc' }, { id: 'asc' }],
  },
} satisfies Prisma.DossierInscriptionSelect;

type DossierListRow = Prisma.DossierInscriptionGetPayload<{ select: typeof DOSSIER_LIST_SELECT }>;

/**
 * Lecture seule sur DossierInscription (listing + agrégats) — volontairement
 * séparé de RegistrationWorkflowService, qui ne porte que la machine à états
 * des transitions (cf. son propre docstring). Liste et effectif portent sur
 * l'année universitaire active (AnneeUniversitaire.estActive), sauf année
 * demandée explicitement pour la liste : jamais un cumul historique.
 */
@Injectable()
export class DossierInscriptionQueryService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  private async activeAnneeId(): Promise<string | null> {
    const annee = await this.prisma.anneeUniversitaire.findFirst({
      where: { estActive: true },
      select: { id: true },
    });
    return annee?.id ?? null;
  }

  async findAll(query: QueryDossierInscriptionDto): Promise<PaginatedDossiersInscriptionResponseDto> {
    const { page, limit } = query;
    const anneeId = query.anneeId ?? (await this.activeAnneeId());

    if (!anneeId) {
      return { data: [], meta: { total: 0, page, limit, totalPages: 0 } };
    }

    const skip = (page - 1) * limit;
    // Chaque mot doit être trouvé : « Fatou Camara » vaut « Camara Fatou ».
    const mots = (query.q ?? '').split(/\s+/).filter(Boolean);
    if (mots.length > 0) {
      const [data, total] = await this.rechercher(mots, anneeId, query);
      return { data, meta: { total, page, limit, totalPages: Math.ceil(total / limit) } };
    }

    const where: Prisma.DossierInscriptionWhereInput = { anneeId };
    if (query.statut) where.statutDossier = query.statut;
    if (query.typeDossier) where.typeDossier = query.typeDossier;

    const [rows, total] = await Promise.all([
      this.prisma.dossierInscription.findMany({
        where,
        select: DOSSIER_LIST_SELECT,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.dossierInscription.count({ where }),
    ]);

    return {
      data: rows.map((row) => this.toListItemDto(row)),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  /** Recherche par mots, avec les mêmes filtres et le même ordre que la liste. */
  private async rechercher(
    mots: string[],
    anneeId: string,
    { page, limit, statut, typeDossier }: QueryDossierInscriptionDto,
  ): Promise<[DossierInscriptionListItemDto[], number]> {
    const conditions = Prisma.join(
      [
        Prisma.sql`d."anneeId" = ${anneeId}`,
        ...(statut ? [Prisma.sql`d."statutDossier" = ${statut}::"StatutDossier"`] : []),
        ...(typeDossier
          ? [Prisma.sql`d."typeDossier" = ${typeDossier}::"TypeDossierInscription"`]
          : []),
        ...mots.map((mot) => Prisma.sql`d."etudiantId" IN (${etudiantsContenant(mot)})`),
      ],
      ' AND ',
    );
    const [data, [{ total }]] = await Promise.all([
      this.prisma.$queryRaw<DossierInscriptionListItemDto[]>`
        SELECT d."id", e."matriculeUnique" AS "matricule",
               u."nom" AS "etudiantNom", u."prenom" AS "etudiantPrenom",
               f."nom" AS "filiere", c."libelle" AS "classeLibelle",
               d."statutDossier", d."dateSoumission"
        FROM "DossierInscription" d
        JOIN "Etudiant" e ON e."id" = d."etudiantId"
        JOIN "Utilisateur" u ON u."id" = e."userId"
        JOIN "Classe" c ON c."id" = d."classeId"
        JOIN "Filiere" f ON f."id" = c."filiereId"
        WHERE ${conditions}
        ORDER BY d."createdAt" DESC, d."id"
        LIMIT ${limit} OFFSET ${(page - 1) * limit}`,
      this.prisma.$queryRaw<[{ total: number }]>`
        SELECT COUNT(*)::int AS "total" FROM "DossierInscription" d WHERE ${conditions}`,
    ]);
    return [data, total];
  }

  /** Fiche d'un dossier, avec la version exigée par les transitions. Consultation journalisée. */
  async findOne(id: string, actorId: string): Promise<DossierInscriptionDetailResponseDto> {
    const row = await this.prisma.dossierInscription.findUnique({
      where: { id },
      select: DOSSIER_DETAIL_SELECT,
    });
    if (!row) throw new NotFoundException("Dossier d'inscription introuvable");
    await this.audit.recordConsultation(this.prisma, {
      entity: 'DossierInscription',
      entityId: id,
      actorId,
    });
    return {
      id: row.id,
      statutDossier: row.statutDossier,
      typeDossier: row.typeDossier,
      version: row.version,
      etudiant: {
        id: row.etudiant.id,
        nom: row.etudiant.utilisateur.nom,
        prenom: row.etudiant.utilisateur.prenom,
        matricule: row.etudiant.matriculeUnique,
        ine: row.etudiant.ine,
        dateNaissance: row.etudiant.dateNaissance,
      },
      classe: {
        id: row.classe.id,
        libelle: row.classe.libelle,
        niveau: row.classe.niveau,
        filiere: row.classe.filiere.nom,
      },
      annee: row.anneeUniversitaire,
      dateSoumission: row.dateSoumission,
      dateValidation: row.dateValidation,
      motifRejet: row.motifRejet,
      createdAt: row.createdAt,
      historique: row.history.map((etape) => ({
        de: etape.fromStatus,
        vers: etape.toStatus,
        le: etape.changedAt,
        par: `${etape.author.prenom} ${etape.author.nom}`,
        commentaire: etape.comment,
      })),
    };
  }

  async stats(): Promise<DossierInscriptionStatsResponseDto> {
    const anneeId = await this.activeAnneeId();
    if (!anneeId) {
      return { effectifInscrit: 0 };
    }

    const effectifInscrit = await this.prisma.dossierInscription.count({
      where: { anneeId, statutDossier: StatutDossier.INSCRIT },
    });

    return { effectifInscrit };
  }

  private toListItemDto(row: DossierListRow): DossierInscriptionListItemDto {
    return {
      id: row.id,
      matricule: row.etudiant.matriculeUnique,
      etudiantNom: row.etudiant.utilisateur.nom,
      etudiantPrenom: row.etudiant.utilisateur.prenom,
      filiere: row.classe.filiere.nom,
      classeLibelle: row.classe.libelle,
      statutDossier: row.statutDossier,
      dateSoumission: row.dateSoumission,
    };
  }
}
