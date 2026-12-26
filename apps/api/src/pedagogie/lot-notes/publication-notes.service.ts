import { ConflictException, Injectable } from '@nestjs/common';
import { EtapeCircuitNotes, Prisma, TypeEpreuve } from '@prisma/client';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { AuditService } from '../../common/audit/audit.service';
import type { PaginationDto, PaginationMetaDto } from '../../common/dto/pagination.dto';
import { PrismaService } from '../../database/prisma/prisma.service';
import type { ListDepotsQueryDto } from './dto/list-depots-query.dto';
import type { PaginatedLotNotesResponseDto } from './dto/lot-notes.response.dto';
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

/** Lot publié communiqué à l'étudiant appelant. */
interface LotCommunique extends CleLotNotes {
  id: string;
  consulteLe: Date | null;
  lotId: string;
  publieLe: Date | null;
  codeCours: string;
  titre: string;
  anneeLibelle: string;
}

interface NoteLue {
  noteBrute: Prisma.Decimal;
  type: TypeEpreuve;
  coursClasseId: string;
  anneeId: string;
}

/**
 * Attente d'une connexion pour dater une première consultation (2 s par défaut
 * chez Prisma) : juste après une publication, toute une classe ouvre ses
 * résultats en même temps.
 */
const ATTENTE_CONNEXION_MS = 5_000;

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

  /**
   * Lots publiés dont l'appelant peut ouvrir le dépôt. Non journalisé : la liste
   * ne contient ni note ni étudiant, comme `GET /lots-notes`.
   */
  depots(query: ListDepotsQueryDto, user: Appelant): Promise<PaginatedLotNotesResponseDto> {
    return this.lots.findPubliesDansPerimetre(query, user, ROLES_DEPOT_SANS_RESTRICTION);
  }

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
        notes: versNotesPubliees(
          (notesParEtudiant.get(c.etudiant.id) ?? []).map((n) => ({
            type: n.epreuve.type,
            noteBrute: n.noteBrute,
          })),
        ),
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
      // En SQL, comme les notes ci-dessous : des `select` imbriqués feraient une
      // requête par table, au moment où toute une promotion ouvre cet écran.
      this.prisma.$queryRaw<LotCommunique[]>`
        SELECT c."id", c."consulteLe", l."id" AS "lotId", l."coursClasseId", l."anneeId",
               l."session", l."publieLe", co."codeCours", co."titre", a."libelle" AS "anneeLibelle"
        FROM "CommunicationNotesEtudiant" c
        JOIN "LotNotes" l ON l."id" = c."lotId"
        JOIN "CoursClasse" cc ON cc."id" = l."coursClasseId"
        JOIN "CoursScenarise" co ON co."id" = cc."coursId"
        JOIN "AnneeUniversitaire" a ON a."id" = l."anneeId"
        WHERE c."etudiantId" = ${etudiant.id} AND l."etapeCourante" = 'PUBLIE'
        ORDER BY c."misADispositionLe" DESC, c."id"
        LIMIT ${query.limit} OFFSET ${(query.page - 1) * query.limit}`,
      this.prisma.communicationNotesEtudiant.count({ where }),
    ]);

    // Notes de l'étudiant dans les cours-classes affichés, rattachées ensuite à
    // leur lot par `cleLotDeNote`. Une condition par lot (`OR`) ajouterait deux
    // jointures par lot. Une note d'un lot non affiché (rattrapage non publié
    // du même cours, par exemple) n'est rattachée à aucun lot de la réponse.
    const notes =
      communications.length === 0
        ? []
        : await this.prisma.$queryRaw<NoteLue[]>`
            SELECT n."noteBrute", ep."type", ep."coursClasseId", i."anneeId"
            FROM "Inscription" i
            JOIN "NoteEtudiant" n ON n."inscriptionId" = i."id"
            JOIN "Epreuve" ep ON ep."id" = n."epreuveId"
            WHERE i."etudiantId" = ${etudiant.id}
              AND i."anneeId" = ANY(${distincts(communications.map((c) => c.anneeId))}::text[])
              AND ep."coursClasseId" = ANY(${distincts(communications.map((c) => c.coursClasseId))}::text[])`;
    const notesParLot = grouper(notes, (n) => cleTexte(cleLotDeNote(n, n)));

    const consultations = await this.journaliserLecture(
      etudiant.id,
      communications.filter((c) => c.consulteLe === null).map((c) => c.id),
      { page: query.page, limit: query.limit, lignes: communications.length },
      user.id,
    );

    return {
      data: communications.map((c) => ({
        lotId: c.lotId,
        coursCode: c.codeCours,
        coursTitre: c.titre,
        anneeLibelle: c.anneeLibelle,
        session: c.session,
        // Non nul : le lot est publié (contrainte CHECK de la migration N-04).
        publieLe: c.publieLe as Date,
        consulteLe: (c.consulteLe ?? consultations.get(c.id)) as Date,
        notes: versNotesPubliees(notesParLot.get(cleTexte(c)) ?? []),
      })),
      meta: buildMeta(total, query),
    };
  }

  /**
   * Trace la lecture, toujours, et date les premières consultations. Renvoie la
   * date de consultation des communications passées en paramètre.
   *
   * Sans première consultation, la trace est une écriture unique : pas de
   * transaction, donc pas de connexion immobilisée. Sinon, dates et traces
   * sont écrites ensemble ou pas du tout.
   */
  private async journaliserLecture(
    etudiantId: string,
    nonConsultees: string[],
    details: { page: number; limit: number; lignes: number },
    acteurId: string,
  ): Promise<Map<string, Date>> {
    const lecture = {
      entity: 'Etudiant' as const,
      entityId: etudiantId,
      actorId: acteurId,
      details: { objet: 'resultats', ...details },
    };
    if (nonConsultees.length === 0) {
      await this.audit.recordConsultation(this.prisma, lecture);
      return new Map();
    }

    return this.prisma.$transaction(async (tx) => {
      const premieres = await this.marquerConsultees(tx, nonConsultees);
      if (premieres.size > 0) {
        await this.audit.recordMany(
          tx,
          [...premieres.entries()].map(([communicationId, consulteLe]) => ({
            action: 'UPDATE' as const,
            entity: 'CommunicationNotesEtudiant' as const,
            entityId: communicationId,
            actorId: acteurId,
            details: { consulteLe: consulteLe.toISOString() },
          })),
        );
      }
      await this.audit.recordConsultation(tx, lecture);

      // Datées entre-temps par une lecture simultanée du même étudiant (autre
      // onglet) : ni redatées ni réauditées, leur date est relue.
      const restantes = nonConsultees.filter((id) => !premieres.has(id));
      if (restantes.length === 0) return premieres;
      const deja = await tx.communicationNotesEtudiant.findMany({
        where: { id: { in: restantes }, consulteLe: { not: null } },
        select: { id: true, consulteLe: true },
      });
      return new Map([...premieres, ...deja.map((c) => [c.id, c.consulteLe as Date] as const)]);
    }, { maxWait: ATTENTE_CONNEXION_MS });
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

function distincts(valeurs: string[]): string[] {
  return [...new Set(valeurs)];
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

function versNotesPubliees(notes: Pick<NoteLue, 'type' | 'noteBrute'>[]): NotePublieeResponseDto[] {
  return notes
    .map((n) => ({ epreuveType: n.type, note: Number(n.noteBrute) }))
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
