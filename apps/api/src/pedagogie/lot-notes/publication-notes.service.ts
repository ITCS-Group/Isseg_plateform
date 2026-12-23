import { ConflictException, Injectable } from '@nestjs/common';
import { EtapeCircuitNotes, Prisma, TypeEpreuve } from '@prisma/client';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { AuditService } from '../../common/audit/audit.service';
import type { PaginationDto, PaginationMetaDto } from '../../common/dto/pagination.dto';
import { PrismaService } from '../../database/prisma/prisma.service';
import type {
  DepotLotNotesResponseDto,
  NotePublieeResponseDto,
  PaginatedResultatsResponseDto,
} from './dto/publication-notes.response.dto';
import { LotNotesService } from './lot-notes.service';
import { type CleLotNotes, cleLotDeNote, filtreNotesDuLot } from './verrou-notes';

type Appelant = Pick<AuthenticatedUser, 'id' | 'roles'>;

/**
 * Rôles qui consultent le dépôt de tout lot publié : les destinataires
 * institutionnels du dépôt unique (Scolarité, DGA Études — spécification
 * Chefs de département § 3.3), le Directeur général qui publie, et ADMIN. Le
 * département (chef, secrétaire, chef de section) y accède dans son périmètre
 * (B-03), l'enseignant pour ses propres cours.
 */
export const ROLES_DEPOT_SANS_RESTRICTION = ['ADMIN', 'DGA_ETUDES', 'DIRECTEUR_GENERAL', 'SCOLARITE'];

const NOTE_PUBLIEE_SELECT = {
  noteBrute: true,
  epreuve: { select: { type: true, coursClasseId: true } },
  inscription: { select: { etudiantId: true, anneeId: true } },
} satisfies Prisma.NoteEtudiantSelect;

type NotePublieeRow = Prisma.NoteEtudiantGetPayload<{
  select: typeof NOTE_PUBLIEE_SELECT;
}>;

/** Ordre d'affichage des épreuves d'un lot. */
const ORDRE_EPREUVES: Record<TypeEpreuve, number> = {
  [TypeEpreuve.CC]: 0,
  [TypeEpreuve.TP]: 1,
  [TypeEpreuve.EXAMEN]: 2,
  [TypeEpreuve.RATTRAPAGE]: 3,
};

/**
 * Consultation des notes publiées (chantier N-04) :
 * - le **dépôt** d'un lot publié, unique et électronique, destiné au
 *   département, à la Scolarité et à la DGA Études ;
 * - les **résultats** de l'étudiant, dont la première lecture d'un lot
 *   renseigne `consulteLe` (preuve de communication).
 *
 * La publication elle-même (passage à PUBLIE, mise à disposition,
 * notifications) est une décision du circuit : `TransitionsLotNotesService`.
 * Ces lectures renvoient des valeurs de notes nominatives : chacune est
 * journalisée comme consultation sensible.
 */
@Injectable()
export class PublicationNotesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly lots: LotNotesService,
  ) {}

  /** Dépôt d'un lot publié : ses étudiants (paginés) et leurs notes. */
  async depot(id: string, query: PaginationDto, user: Appelant): Promise<DepotLotNotesResponseDto> {
    const lot = await this.lots.findResumeDansPerimetre(id, user, ROLES_DEPOT_SANS_RESTRICTION);
    if (lot.etapeCourante !== EtapeCircuitNotes.PUBLIE) {
      throw new ConflictException("Le lot n'est pas publié : son dépôt n'est pas encore constitué.");
    }

    const where: Prisma.CommunicationNotesEtudiantWhereInput = { lotId: id };
    const [communications, total] = await Promise.all([
      this.prisma.communicationNotesEtudiant.findMany({
        where,
        select: {
          misADispositionLe: true,
          consulteLe: true,
          etudiant: {
            select: {
              id: true,
              matriculeUnique: true,
              ine: true,
              utilisateur: { select: { nom: true, prenom: true } },
            },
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
      this.prisma.communicationNotesEtudiant.count({ where }),
    ]);

    const etudiantIds = communications.map((c) => c.etudiant.id);
    const notes =
      etudiantIds.length === 0
        ? []
        : await this.prisma.noteEtudiant.findMany({
            where: {
              AND: [filtreNotesDuLot(lot), { inscription: { etudiantId: { in: etudiantIds } } }],
            },
            select: NOTE_PUBLIEE_SELECT,
          });
    const notesParEtudiant = grouper(notes, (n) => n.inscription.etudiantId);

    await this.audit.recordConsultation(this.prisma, {
      entity: 'LotNotes',
      entityId: id,
      actorId: user.id,
      details: {
        objet: 'depot',
        page: query.page,
        limit: query.limit,
        lignes: communications.length,
      },
    });

    return {
      lot,
      data: communications.map((c) => ({
        etudiantId: c.etudiant.id,
        matricule: c.etudiant.matriculeUnique,
        ine: c.etudiant.ine,
        nom: c.etudiant.utilisateur.nom,
        prenom: c.etudiant.utilisateur.prenom,
        misADispositionLe: c.misADispositionLe,
        consulteLe: c.consulteLe,
        notes: versNotesPubliees(notesParEtudiant.get(c.etudiant.id) ?? []),
      })),
      meta: buildMeta(total, query),
    };
  }

  /**
   * Résultats publiés de l'étudiant appelant, par lot, les plus récents
   * d'abord. Un compte sans fiche étudiant reçoit une liste vide. La première
   * lecture d'un lot renseigne `consulteLe`, une seule fois.
   */
  async resultatsEtudiant(query: PaginationDto, user: Appelant): Promise<PaginatedResultatsResponseDto> {
    const etudiant = await this.prisma.etudiant.findUnique({
      where: { userId: user.id },
      select: { id: true },
    });
    if (!etudiant) return { data: [], meta: buildMeta(0, query) };

    // Lot toujours publié : la correction après publication (N-06) devra
    // préserver cette condition ou la revoir.
    const where: Prisma.CommunicationNotesEtudiantWhereInput = {
      etudiantId: etudiant.id,
      lot: { etapeCourante: EtapeCircuitNotes.PUBLIE },
    };
    const [communications, total] = await Promise.all([
      this.prisma.communicationNotesEtudiant.findMany({
        where,
        select: {
          id: true,
          consulteLe: true,
          lot: {
            select: {
              id: true,
              coursClasseId: true,
              anneeId: true,
              session: true,
              publieLe: true,
              coursClasse: {
                select: { cours: { select: { codeCours: true, titre: true } } },
              },
              anneeUniversitaire: { select: { libelle: true } },
            },
          },
        },
        orderBy: [{ misADispositionLe: 'desc' }, { id: 'asc' }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.communicationNotesEtudiant.count({ where }),
    ]);

    const notes =
      communications.length === 0
        ? []
        : await this.prisma.noteEtudiant.findMany({
            where: {
              AND: [
                { inscription: { etudiantId: etudiant.id } },
                { OR: communications.map((c) => filtreNotesDuLot(c.lot)) },
              ],
            },
            select: NOTE_PUBLIEE_SELECT,
          });
    const notesParLot = grouper(notes, (n) => cleTexte(cleLotDeNote(n.epreuve, n.inscription)));

    const consultations = await this.prisma.$transaction(async (tx) => {
      const nonConsultees = communications.filter((c) => c.consulteLe === null).map((c) => c.id);
      const premieres = await this.marquerConsultees(tx, nonConsultees);
      if (premieres.size > 0) {
        await this.audit.recordMany(
          tx,
          [...premieres.entries()].map(([communicationId, consulteLe]) => ({
            action: 'UPDATE' as const,
            entity: 'CommunicationNotesEtudiant' as const,
            entityId: communicationId,
            actorId: user.id,
            details: { consulteLe: consulteLe.toISOString() },
          })),
        );
      }
      await this.audit.recordConsultation(tx, {
        entity: 'Etudiant',
        entityId: etudiant.id,
        actorId: user.id,
        details: {
          objet: 'resultats',
          page: query.page,
          limit: query.limit,
          lignes: communications.length,
        },
      });
      return premieres;
    });

    return {
      data: communications.map((c) => ({
        lotId: c.lot.id,
        coursCode: c.lot.coursClasse.cours.codeCours,
        coursTitre: c.lot.coursClasse.cours.titre,
        anneeLibelle: c.lot.anneeUniversitaire.libelle,
        session: c.lot.session,
        // Non nul : le lot est publié (contrainte CHECK de la migration N-04).
        publieLe: c.lot.publieLe as Date,
        consulteLe: (c.consulteLe ?? consultations.get(c.id)) as Date,
        notes: versNotesPubliees(notesParLot.get(cleTexte(c.lot)) ?? []),
      })),
      meta: buildMeta(total, query),
    };
  }

  /**
   * Renseigne `consulteLe` des communications encore non consultées, en une
   * requête qui renvoie celles qu'elle a effectivement modifiées : deux
   * lectures simultanées ne datent la consultation qu'une fois.
   */
  private async marquerConsultees(tx: Prisma.TransactionClient, ids: string[]): Promise<Map<string, Date>> {
    if (ids.length === 0) return new Map();
    const lignes = await tx.$queryRaw<{ id: string; consulteLe: Date }[]>`
      UPDATE "CommunicationNotesEtudiant"
      SET "consulteLe" = now()
      WHERE "id" = ANY(${ids}::text[]) AND "consulteLe" IS NULL
      RETURNING "id", "consulteLe"`;
    return new Map(lignes.map((l) => [l.id, l.consulteLe]));
  }
}

function cleTexte(cle: CleLotNotes): string {
  return `${cle.coursClasseId}|${cle.anneeId}|${cle.session}`;
}

function grouper<T>(lignes: T[], cle: (ligne: T) => string): Map<string, T[]> {
  const groupes = new Map<string, T[]>();
  for (const ligne of lignes) {
    const k = cle(ligne);
    const groupe = groupes.get(k);
    if (groupe) groupe.push(ligne);
    else groupes.set(k, [ligne]);
  }
  return groupes;
}

function versNotesPubliees(notes: NotePublieeRow[]): NotePublieeResponseDto[] {
  return notes
    .map((n) => ({ epreuveType: n.epreuve.type, note: Number(n.noteBrute) }))
    .sort((a, b) => ORDRE_EPREUVES[a.epreuveType] - ORDRE_EPREUVES[b.epreuveType]);
}

function buildMeta(total: number, query: PaginationDto): PaginationMetaDto {
  return {
    total,
    page: query.page,
    limit: query.limit,
    totalPages: Math.max(1, Math.ceil(total / query.limit)),
  };
}
