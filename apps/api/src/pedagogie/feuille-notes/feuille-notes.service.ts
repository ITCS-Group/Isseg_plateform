import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { AuditService } from '../../common/audit/audit.service';
import type { PaginationDto, PaginationMetaDto } from '../../common/dto/pagination.dto';
import { PrismaService } from '../../database/prisma/prisma.service';
import type {
  PaginatedAnneeCoursClasseResponseDto,
  PaginatedEtudiantFeuilleResponseDto,
} from './dto/feuille-notes.response.dto';
import type { ListFeuilleNotesQueryDto } from './dto/list-feuille-notes-query.dto';

type Appelant = Pick<AuthenticatedUser, 'id'>;

/**
 * Feuille de notes d'un cours-classe : ce qu'il faut à l'enseignant titulaire
 * pour saisir ses notes et constituer son lot, sans lui ouvrir le référentiel
 * des années ni la liste générale des inscriptions. Lecture seule, réservée au
 * titulaire du cours ; aucun autre rôle n'en est dispensé.
 */
@Injectable()
export class FeuilleNotesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** Années où la classe a des inscrits actifs, ou un lot de notes pour ce cours. */
  async annees(
    coursClasseId: string,
    query: PaginationDto,
    user: Appelant,
  ): Promise<PaginatedAnneeCoursClasseResponseDto> {
    const { classeId } = await this.coursClasseDuTitulaire(coursClasseId, user);
    const where: Prisma.AnneeUniversitaireWhereInput = {
      OR: [
        { inscriptions: { some: { classeId, estActive: true } } },
        { lotsNotes: { some: { coursClasseId } } },
      ],
    };

    const [data, total] = await Promise.all([
      this.prisma.anneeUniversitaire.findMany({
        where,
        select: { id: true, libelle: true, estActive: true },
        orderBy: [{ dateDebut: 'desc' }, { id: 'asc' }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.anneeUniversitaire.count({ where }),
    ]);
    return { data, meta: this.buildMeta(total, query) };
  }

  /**
   * Étudiants inscrits dans la classe pour l'année, avec leurs notes dans ce
   * cours. Un étudiant dont l'inscription n'est plus active n'apparaît que s'il
   * y a déjà une note. Consultation journalisée : les notes ne sont pas publiées.
   */
  async etudiants(
    coursClasseId: string,
    query: ListFeuilleNotesQueryDto,
    user: Appelant,
  ): Promise<PaginatedEtudiantFeuilleResponseDto> {
    const { classeId } = await this.coursClasseDuTitulaire(coursClasseId, user);
    const where: Prisma.InscriptionWhereInput = {
      classeId,
      anneeId: query.anneeId,
      OR: [{ estActive: true }, { notes: { some: { epreuve: { coursClasseId } } } }],
    };

    const [rows, total] = await Promise.all([
      this.prisma.inscription.findMany({
        where,
        select: {
          id: true,
          estActive: true,
          etudiant: {
            select: { matriculeUnique: true, utilisateur: { select: { nom: true, prenom: true } } },
          },
          notes: {
            where: { epreuve: { coursClasseId } },
            select: { id: true, epreuveId: true, noteBrute: true },
            orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          },
        },
        orderBy: [
          { etudiant: { utilisateur: { nom: 'asc' } } },
          { etudiant: { utilisateur: { prenom: 'asc' } } },
          { id: 'asc' },
        ],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.inscription.count({ where }),
    ]);

    await this.audit.recordConsultation(this.prisma, {
      entity: 'NoteEtudiant',
      entityId: coursClasseId,
      actorId: user.id,
      details: {
        perimetre: 'coursClasse',
        filtres: { anneeId: query.anneeId, page: query.page, limit: query.limit },
        nombreLignes: rows.length,
      },
    });

    return {
      data: rows.map((row) => ({
        inscriptionId: row.id,
        matricule: row.etudiant.matriculeUnique,
        nom: row.etudiant.utilisateur.nom,
        prenom: row.etudiant.utilisateur.prenom,
        estActive: row.estActive,
        notes: row.notes.map((n) => ({ id: n.id, epreuveId: n.epreuveId, noteBrute: Number(n.noteBrute) })),
      })),
      meta: this.buildMeta(total, query),
    };
  }

  /** Même contrôle que la saisie d'une note (note-etudiant), sans rôle dispensé. */
  private async coursClasseDuTitulaire(id: string, user: Appelant): Promise<{ classeId: string }> {
    const coursClasse = await this.prisma.coursClasse.findUnique({
      where: { id },
      select: {
        classeId: true,
        cours: { select: { enseignant: { select: { personnel: { select: { userId: true } } } } } },
      },
    });
    if (!coursClasse) {
      throw new NotFoundException(`Association CoursClasse introuvable (id: ${id})`);
    }
    if (coursClasse.cours.enseignant.personnel.userId !== user.id) {
      throw new ForbiddenException("Vous n'êtes pas l'enseignant titulaire de ce cours.");
    }
    return { classeId: coursClasse.classeId };
  }

  private buildMeta(total: number, { page, limit }: PaginationDto): PaginationMetaDto {
    return { total, page, limit, totalPages: Math.max(1, Math.ceil(total / limit)) };
  }
}
