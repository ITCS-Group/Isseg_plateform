import {
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, StatutValidation } from '@prisma/client';
import { PerimetreService } from '../../academic/perimetre/perimetre.service';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import type { PaginationMetaDto } from '../../common/dto/pagination.dto';
import { AuditService } from '../../common/audit/audit.service';
import { CONSULTATION_SANS_PERIMETRE } from '../../common/audit/audit.types';
import { PrismaService } from '../../database/prisma/prisma.service';
import { cleLotDeNote, filtreNotesDuLot, verifierSaisieOuverte } from '../lot-notes/verrou-notes';
import { PorteeLecture, resoudrePorteeLecture } from '../portee-lecture';
import { CreateNoteEtudiantDto } from './dto/create-note-etudiant.dto';
import { ListNoteEtudiantQueryDto } from './dto/list-note-etudiant-query.dto';
import { UpdateNoteEtudiantDto } from './dto/update-note-etudiant.dto';
import {
  NoteEtudiantResponseDto,
  PaginatedNoteEtudiantResponseDto,
} from './dto/note-etudiant.response.dto';

/** Rôles dispensés de la vérification de propriété enseignant (§7 spécification). */
const OWNERSHIP_EXEMPT_ROLES = ['ADMIN', 'DGA_ETUDES'];

/**
 * Rôles qui voient toutes les notes. Depuis B-03, CHEF_DEPARTEMENT n'en fait
 * plus partie : il ne voit que les notes des cours-classes des filières de son
 * périmètre (voir `../portee-lecture.ts`).
 */
const UNSCOPED_ROLES = ['ADMIN', 'DGA_ETUDES'];

/**
 * Restriction de périmètre (B-03) d'un rôle à périmètre : notes des
 * cours-classes des filières de son périmètre, plus celles de ses propres
 * cours s'il est aussi ENSEIGNANT. `null` pour les autres portées.
 */
function restrictionNotes(portee: PorteeLecture): Prisma.NoteEtudiantWhereInput | null {
  if (portee.type !== 'perimetre') return null;
  return {
    OR: [
      { epreuve: { coursClasse: { classe: { filiereId: { in: portee.filiereIds } } } } },
      ...(portee.enseignantId
        ? [{ epreuve: { coursClasse: { cours: { enseignantId: portee.enseignantId } } } }]
        : []),
    ],
  };
}

const NOTE_ETUDIANT_SELECT = {
  id: true,
  epreuveId: true,
  inscriptionId: true,
  noteBrute: true,
  createdAt: true,
  updatedAt: true,
  epreuve: {
    select: {
      type: true,
      // Clé du lot de notes (verrouillage N-02), non exposée dans le DTO.
      coursClasseId: true,
      coursClasse: {
        select: {
          cours: { select: { codeCours: true, titre: true } },
          classe: { select: { libelle: true } },
        },
      },
    },
  },
  inscription: {
    select: {
      anneeId: true,
      etudiant: {
        select: {
          matriculeUnique: true,
          utilisateur: { select: { nom: true, prenom: true } },
        },
      },
    },
  },
} satisfies Prisma.NoteEtudiantSelect;

/** Notes d'un lot regroupées par étudiant, dans un ordre stable d'une page à l'autre. */
const ORDRE_NOTES_DU_LOT = [
  { inscription: { etudiant: { utilisateur: { nom: 'asc' } } } },
  { inscription: { etudiant: { utilisateur: { prenom: 'asc' } } } },
  { inscriptionId: 'asc' },
  { epreuve: { type: 'asc' } },
  { id: 'asc' },
] satisfies Prisma.NoteEtudiantOrderByWithRelationInput[];

type NoteEtudiantRow = Prisma.NoteEtudiantGetPayload<{ select: typeof NOTE_ETUDIANT_SELECT }>;

/**
 * Note + chaîne de propriété enseignant + champs lisibles d'affichage, en une
 * seule requête. Sur-ensemble de NOTE_ETUDIANT_SELECT (mêmes champs
 * d'enrichissement) + la chaîne de propriété nécessaire à update() : le
 * chemin "note inchangée" (cf. update()) retourne this.toDto() directement
 * sur le résultat de ce select, qui doit donc rester structurellement
 * compatible avec NoteEtudiantRow.
 */
const NOTE_WITH_OWNERSHIP_SELECT = {
  id: true,
  epreuveId: true,
  inscriptionId: true,
  noteBrute: true,
  createdAt: true,
  updatedAt: true,
  epreuve: {
    select: {
      type: true,
      // Clé du lot de notes (verrouillage N-02), non exposée dans le DTO.
      coursClasseId: true,
      coursClasse: {
        select: {
          classeId: true,
          cours: {
            select: {
              codeCours: true,
              titre: true,
              enseignant: {
                select: {
                  personnel: { select: { userId: true } },
                },
              },
            },
          },
          classe: { select: { libelle: true } },
        },
      },
    },
  },
  inscription: {
    select: {
      anneeId: true,
      classeId: true,
      etudiant: {
        select: {
          matriculeUnique: true,
          utilisateur: { select: { nom: true, prenom: true } },
        },
      },
    },
  },
} satisfies Prisma.NoteEtudiantSelect;

/** Une note ne concerne qu'un étudiant inscrit dans la classe du cours, quel que soit l'appelant. */
function verifierClasse(coursClasse: { classeId: string }, inscription: { classeId: string }): void {
  if (coursClasse.classeId !== inscription.classeId) {
    throw new ConflictException("L'étudiant n'est pas inscrit dans la classe de ce cours.");
  }
}

/**
 * La protection de suppression liée à NoteEtudiantHistory sera ajoutée à une
 * étape suivante validée séparément.
 */
@Injectable()
export class NoteEtudiantService {
  private readonly logger = new Logger(NoteEtudiantService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly perimetres: PerimetreService,
  ) {}

  // ── Lecture ───────────────────────────────────────────────────────────────
  //
  // Les notes sont une donnée sensible : aucune notion de publication n'existe
  // encore, toute note est donc considérée comme non publiée et chaque
  // consultation (liste ou détail) est journalisée — une entrée `READ` par
  // requête, jamais une par ligne (règle § 5.3 de REGLES_IMPLEMENTATION.md).
  // L'audit est écrit hors transaction avec `this.prisma`, après la lecture et
  // avant de rendre les données : s'il échoue, l'exception remonte et la
  // consultation est refusée plutôt que non tracée. Aucune note ni identité
  // d'étudiant n'est recopiée dans `details`.

  async findAll(
    query: ListNoteEtudiantQueryDto,
    user: Pick<AuthenticatedUser, 'id' | 'roles'>,
  ): Promise<PaginatedNoteEtudiantResponseDto> {
    const portee = await this.portee(user);
    const forced = portee.type === 'enseignant';
    if (portee.type === 'enseignant' && portee.enseignantId === null) {
      // ENSEIGNANT sans fiche Enseignant liée à son compte : aucune note à afficher.
      await this.auditConsultationListe(
        query,
        user.id,
        { enseignantId: null, forced: true, perimetreAcademique: false },
        0,
      );
      return { data: [], meta: this.buildMeta(0, query) };
    }
    const enseignantId = portee.type === 'enseignant' ? portee.enseignantId : query.enseignantId;
    const restriction = restrictionNotes(portee);
    const filtreLot = query.lotId ? await this.filtreLot(query.lotId) : null;
    // En AND : le filtre du lot s'ajoute à la portée de lecture, sans la remplacer.
    const conditions = [restriction, filtreLot].filter((c) => c !== null);

    const where: Prisma.NoteEtudiantWhereInput = {
      epreuveId: query.epreuveId,
      inscriptionId: query.inscriptionId,
      ...(enseignantId ? { epreuve: { coursClasse: { cours: { enseignantId } } } } : {}),
      ...(conditions.length > 0 && { AND: conditions }),
    };

    const [rows, total] = await Promise.all([
      this.prisma.noteEtudiant.findMany({
        where,
        select: NOTE_ETUDIANT_SELECT,
        orderBy: query.lotId ? ORDRE_NOTES_DU_LOT : { createdAt: 'desc' },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.noteEtudiant.count({ where }),
    ]);

    await this.auditConsultationListe(
      query,
      user.id,
      { enseignantId: enseignantId ?? null, forced, perimetreAcademique: restriction !== null },
      rows.length,
    );

    return { data: rows.map(this.toDto), meta: this.buildMeta(total, query) };
  }

  /** Notes d'un lot ; aucune pour un lot inconnu, comme pour les autres filtres. */
  private async filtreLot(lotId: string): Promise<Prisma.NoteEtudiantWhereInput> {
    const lot = await this.prisma.lotNotes.findUnique({
      where: { id: lotId },
      select: { coursClasseId: true, anneeId: true, session: true },
    });
    return lot ? filtreNotesDuLot(lot) : { id: { in: [] } };
  }

  /**
   * Journalise une consultation de liste de notes.
   *
   * `entityId` = le périmètre filtré le plus précis (épreuve, puis inscription,
   * puis lot, puis enseignant), sinon `'*'` ; `details.perimetre` indique lequel, pour
   * que l'identifiant reste interprétable.
   */
  private async auditConsultationListe(
    query: ListNoteEtudiantQueryDto,
    actorId: string,
    scope: { enseignantId: string | null; forced: boolean; perimetreAcademique: boolean },
    nombreLignes: number,
  ): Promise<void> {
    const perimetres: Array<[string, string | null | undefined]> = [
      ['epreuve', query.epreuveId],
      ['inscription', query.inscriptionId],
      ['lot', query.lotId],
      ['enseignant', scope.enseignantId],
    ];
    const perimetre = perimetres.find(([, id]) => !!id);

    await this.audit.recordConsultation(this.prisma, {
      entity: 'NoteEtudiant',
      entityId: perimetre?.[1] ?? CONSULTATION_SANS_PERIMETRE,
      actorId,
      details: {
        perimetre: perimetre?.[0] ?? null,
        filtres: {
          epreuveId: query.epreuveId ?? null,
          inscriptionId: query.inscriptionId ?? null,
          ...(query.lotId && { lotId: query.lotId }),
          enseignantId: scope.enseignantId,
          enseignantImpose: scope.forced,
          // Présent seulement pour un rôle à périmètre (B-03) : la liste a été
          // restreinte aux filières de son périmètre.
          ...(scope.perimetreAcademique && { perimetreAcademique: true }),
          page: query.page,
          limit: query.limit,
        },
        nombreLignes,
      },
    });
  }

  private buildMeta(total: number, query: ListNoteEtudiantQueryDto): PaginationMetaDto {
    return {
      total,
      page: query.page,
      limit: query.limit,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    };
  }

  /**
   * Portée de lecture de l'appelant. Un ENSEIGNANT seul est restreint de force
   * aux notes de ses cours : il ne peut pas consulter celles d'un collègue via
   * `?enseignantId=` — c'est une restriction d'autorisation, pas juste un
   * filtre d'affichage (les notes sont une donnée sensible). Un rôle à
   * périmètre (B-03) voit les notes des filières de son périmètre, plus celles
   * de ses propres cours s'il est aussi ENSEIGNANT.
   */
  private portee(user: Pick<AuthenticatedUser, 'id' | 'roles'>): Promise<PorteeLecture> {
    return resoudrePorteeLecture(this.perimetres, this.prisma, user, UNSCOPED_ROLES);
  }

  /**
   * Détail d'une note. Hors périmètre (rôle à périmètre, B-03) : 404, sans
   * journal de consultation puisque rien n'est rendu. Un ENSEIGNANT seul n'est
   * pas restreint ici (comportement antérieur à B-03, conservé).
   */
  async findOne(
    id: string,
    user: Pick<AuthenticatedUser, 'id' | 'roles'>,
  ): Promise<NoteEtudiantResponseDto> {
    const restriction = restrictionNotes(await this.portee(user));
    const row = await this.findRowOrThrow(id, restriction);

    await this.audit.recordConsultation(this.prisma, {
      entity: 'NoteEtudiant',
      entityId: id,
      actorId: user.id,
    });

    return this.toDto(row);
  }

  // ── Création ──────────────────────────────────────────────────────────────

  async create(
    dto: CreateNoteEtudiantDto,
    currentUser: Pick<AuthenticatedUser, 'id' | 'roles'>,
  ): Promise<NoteEtudiantResponseDto> {
    // Récupéré avec la chaîne de propriété complète en une seule requête :
    // Epreuve → CoursClasse → CoursScenarise → Enseignant → Personnel.
    // Toutes ces relations sont obligatoires (FK NOT NULL) : si `epreuve`
    // existe, la chaîne entière existe nécessairement aussi.
    const epreuve = await this.prisma.epreuve.findUnique({
      where: { id: dto.epreuveId },
      include: {
        coursClasse: {
          include: {
            cours: {
              include: {
                enseignant: { include: { personnel: true } },
              },
            },
          },
        },
      },
    });
    if (!epreuve) {
      throw new NotFoundException(`Epreuve introuvable (id: ${dto.epreuveId})`);
    }

    const inscription = await this.prisma.inscription.findUnique({ where: { id: dto.inscriptionId } });
    if (!inscription) {
      throw new NotFoundException(`Inscription introuvable (id: ${dto.inscriptionId})`);
    }

    const existing = await this.prisma.noteEtudiant.findUnique({
      where: {
        epreuveId_inscriptionId: { epreuveId: dto.epreuveId, inscriptionId: dto.inscriptionId },
      },
    });
    if (existing) {
      throw new ConflictException('Une note existe déjà pour cette épreuve et cette inscription.');
    }

    const coursScenarise = epreuve.coursClasse.cours;

    if (coursScenarise.statutValidation !== StatutValidation.APPROUVE) {
      throw new ConflictException('Le cours doit être approuvé avant de pouvoir recevoir des notes.');
    }

    const isExempt = currentUser.roles.some((role) => OWNERSHIP_EXEMPT_ROLES.includes(role));
    if (!isExempt && coursScenarise.enseignant.personnel.userId !== currentUser.id) {
      throw new ForbiddenException("Vous n'êtes pas l'enseignant titulaire de ce cours.");
    }
    verifierClasse(epreuve.coursClasse, inscription);

    const created = await this.prisma.$transaction(async (tx) => {
      // N-02 : aucune note ajoutée à un lot qui a quitté la saisie enseignant.
      await verifierSaisieOuverte(tx, cleLotDeNote(epreuve, inscription));

      const note = await tx.noteEtudiant.create({
        data: {
          epreuveId: dto.epreuveId,
          inscriptionId: dto.inscriptionId,
          noteBrute: dto.noteBrute,
        },
        select: NOTE_ETUDIANT_SELECT,
      });

      // La VALEUR de la note n'est volontairement pas journalisée ici :
      // NoteEtudiantHistory reste la traçabilité spécialisée des valeurs.
      // L'audit générique répond seulement à « qui a créé quelle note, quand ».
      await this.audit.record(tx, {
        action: 'CREATE',
        entity: 'NoteEtudiant',
        entityId: note.id,
        actorId: currentUser.id,
        details: { epreuveId: dto.epreuveId, inscriptionId: dto.inscriptionId },
      });

      return note;
    });

    this.logger.log(
      `NoteEtudiant créée (epreuveId: ${dto.epreuveId}, inscriptionId: ${dto.inscriptionId}) par ${currentUser.id}`,
    );
    return this.toDto(created);
  }

  // ── Modification ──────────────────────────────────────────────────────────

  async update(
    id: string,
    dto: UpdateNoteEtudiantDto,
    currentUser: Pick<AuthenticatedUser, 'id' | 'roles'>,
  ): Promise<NoteEtudiantResponseDto> {
    const note = await this.prisma.noteEtudiant.findUnique({
      where: { id },
      select: NOTE_WITH_OWNERSHIP_SELECT,
    });
    if (!note) {
      throw new NotFoundException(`NoteEtudiant introuvable (id: ${id})`);
    }

    const ownerUserId = note.epreuve.coursClasse.cours.enseignant.personnel.userId;
    const isExempt = currentUser.roles.some((role) => OWNERSHIP_EXEMPT_ROLES.includes(role));
    if (!isExempt && ownerUserId !== currentUser.id) {
      throw new ForbiddenException("Vous n'êtes pas l'enseignant titulaire de ce cours.");
    }

    const ancienneValeur = note.noteBrute;
    const nouvelleValeur = dto.noteBrute;

    if (Number(ancienneValeur) === nouvelleValeur) {
      return this.toDto(note);
    }
    verifierClasse(note.epreuve.coursClasse, note.inscription);

    const updated = await this.prisma.$transaction(async (tx) => {
      // N-02 : contrôle dans la transaction, sous verrou partagé du lot.
      await verifierSaisieOuverte(tx, cleLotDeNote(note.epreuve, note.inscription));

      const row = await tx.noteEtudiant.update({
        where: { id },
        data: { noteBrute: nouvelleValeur },
        select: NOTE_ETUDIANT_SELECT,
      });

      await tx.noteEtudiantHistory.create({
        data: {
          noteEtudiantId: id,
          ancienneValeur,
          nouvelleValeur,
          modifieParId: currentUser.id,
          motif: dto.motif ?? null,
        },
      });

      return row;
    });

    this.logger.log(`NoteEtudiant modifiée : ${id} par ${currentUser.id}`);
    return this.toDto(updated);
  }

  // ── Suppression ───────────────────────────────────────────────────────────

  async remove(id: string, actorId: string): Promise<void> {
    // Épreuve et inscription capturées avant la suppression, sans la valeur.
    const note = await this.findRowOrThrow(id, null);

    const historyCount = await this.prisma.noteEtudiantHistory.count({
      where: { noteEtudiantId: id },
    });
    if (historyCount > 0) {
      throw new ConflictException(
        `Impossible de supprimer la NoteEtudiant ${id} : un historique existe.`,
      );
    }

    await this.prisma.$transaction(async (tx) => {
      // N-02 : une note d'un lot soumis au circuit n'est jamais supprimée.
      await verifierSaisieOuverte(tx, cleLotDeNote(note.epreuve, note.inscription));

      await tx.noteEtudiant.delete({ where: { id } });

      await this.audit.record(tx, {
        action: 'DELETE',
        entity: 'NoteEtudiant',
        entityId: id,
        actorId,
        details: { epreuveId: note.epreuveId, inscriptionId: note.inscriptionId },
      });
    });

    this.logger.log(`NoteEtudiant supprimée : ${id}`);
  }

  // ── Helpers privés ────────────────────────────────────────────────────────

  private async findRowOrThrow(
    id: string,
    restriction: Prisma.NoteEtudiantWhereInput | null,
  ): Promise<NoteEtudiantRow> {
    const row = await this.prisma.noteEtudiant.findUnique({
      where: { id, ...(restriction && { AND: [restriction] }) },
      select: NOTE_ETUDIANT_SELECT,
    });
    if (!row) throw new NotFoundException(`NoteEtudiant introuvable (id: ${id})`);
    return row;
  }

  private toDto(row: NoteEtudiantRow): NoteEtudiantResponseDto {
    return {
      id: row.id,
      epreuveId: row.epreuveId,
      inscriptionId: row.inscriptionId,
      noteBrute: Number(row.noteBrute),
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      epreuveType: row.epreuve.type,
      coursCode: row.epreuve.coursClasse.cours.codeCours,
      coursTitre: row.epreuve.coursClasse.cours.titre,
      classeLibelle: row.epreuve.coursClasse.classe.libelle,
      etudiantNom: row.inscription.etudiant.utilisateur.nom,
      etudiantPrenom: row.inscription.etudiant.utilisateur.prenom,
      etudiantMatricule: row.inscription.etudiant.matriculeUnique,
    };
  }
}
