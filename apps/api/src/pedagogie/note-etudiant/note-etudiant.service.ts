import {
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, StatutValidation } from '@prisma/client';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import type { PaginationMetaDto } from '../../common/dto/pagination.dto';
import { AuditService } from '../../common/audit/audit.service';
import { CONSULTATION_SANS_PERIMETRE } from '../../common/audit/audit.types';
import { PrismaService } from '../../database/prisma/prisma.service';
import { CreateNoteEtudiantDto } from './dto/create-note-etudiant.dto';
import { ListNoteEtudiantQueryDto } from './dto/list-note-etudiant-query.dto';
import { UpdateNoteEtudiantDto } from './dto/update-note-etudiant.dto';
import {
  NoteEtudiantResponseDto,
  PaginatedNoteEtudiantResponseDto,
} from './dto/note-etudiant.response.dto';

/** Rôles dispensés de la vérification de propriété enseignant (§7 spécification). */
const OWNERSHIP_EXEMPT_ROLES = ['ADMIN', 'DGA_ETUDES'];

/** Rôles qui voient toutes les notes, sans restriction à leurs propres cours. */
const UNSCOPED_ROLES = ['ADMIN', 'DGA_ETUDES', 'CHEF_DEPARTEMENT'];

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
      etudiant: {
        select: {
          matriculeUnique: true,
          utilisateur: { select: { nom: true, prenom: true } },
        },
      },
    },
  },
} satisfies Prisma.NoteEtudiantSelect;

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
      coursClasse: {
        select: {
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
      etudiant: {
        select: {
          matriculeUnique: true,
          utilisateur: { select: { nom: true, prenom: true } },
        },
      },
    },
  },
} satisfies Prisma.NoteEtudiantSelect;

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
    const scope = await this.resolveForcedEnseignantId(user);
    if (scope.forced && scope.enseignantId === null) {
      // ENSEIGNANT sans fiche Enseignant liée à son compte : aucune note à afficher.
      await this.auditConsultationListe(query, user.id, { enseignantId: null, forced: true }, 0);
      return { data: [], meta: this.buildMeta(0, query) };
    }
    const enseignantId = scope.forced ? scope.enseignantId : query.enseignantId;

    const where: Prisma.NoteEtudiantWhereInput = {
      epreuveId: query.epreuveId,
      inscriptionId: query.inscriptionId,
      ...(enseignantId ? { epreuve: { coursClasse: { cours: { enseignantId } } } } : {}),
    };

    const [rows, total] = await Promise.all([
      this.prisma.noteEtudiant.findMany({
        where,
        select: NOTE_ETUDIANT_SELECT,
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.noteEtudiant.count({ where }),
    ]);

    await this.auditConsultationListe(
      query,
      user.id,
      { enseignantId: enseignantId ?? null, forced: scope.forced },
      rows.length,
    );

    return { data: rows.map(this.toDto), meta: this.buildMeta(total, query) };
  }

  /**
   * Journalise une consultation de liste de notes.
   *
   * `entityId` = le périmètre filtré le plus précis (épreuve, puis inscription,
   * puis enseignant), sinon `'*'` ; `details.perimetre` indique lequel, pour
   * que l'identifiant reste interprétable.
   */
  private async auditConsultationListe(
    query: ListNoteEtudiantQueryDto,
    actorId: string,
    scope: { enseignantId: string | null; forced: boolean },
    nombreLignes: number,
  ): Promise<void> {
    const perimetres: Array<[string, string | null | undefined]> = [
      ['epreuve', query.epreuveId],
      ['inscription', query.inscriptionId],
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
          enseignantId: scope.enseignantId,
          enseignantImpose: scope.forced,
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
   * Détermine si la liste doit être restreinte de force aux notes des cours
   * d'un seul enseignant (l'appelant lui-même) : le cas ENSEIGNANT sans rôle
   * dispensé. Empêche un enseignant de consulter les notes des cours d'un
   * collègue via `?enseignantId=` — c'est une restriction d'autorisation,
   * pas juste un filtre d'affichage (les notes sont une donnée sensible).
   */
  private async resolveForcedEnseignantId(
    user: Pick<AuthenticatedUser, 'id' | 'roles'>,
  ): Promise<{ forced: true; enseignantId: string | null } | { forced: false }> {
    if (user.roles.some((role) => UNSCOPED_ROLES.includes(role))) {
      return { forced: false };
    }
    if (!user.roles.includes('ENSEIGNANT')) {
      return { forced: false };
    }
    const enseignant = await this.prisma.enseignant.findFirst({
      where: { personnel: { userId: user.id } },
      select: { id: true },
    });
    return { forced: true, enseignantId: enseignant?.id ?? null };
  }

  async findOne(id: string, actorId: string): Promise<NoteEtudiantResponseDto> {
    const row = await this.findRowOrThrow(id);

    await this.audit.recordConsultation(this.prisma, {
      entity: 'NoteEtudiant',
      entityId: id,
      actorId,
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

    const created = await this.prisma.$transaction(async (tx) => {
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

    const updated = await this.prisma.$transaction(async (tx) => {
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
    const note = await this.findRowOrThrow(id);

    const historyCount = await this.prisma.noteEtudiantHistory.count({
      where: { noteEtudiantId: id },
    });
    if (historyCount > 0) {
      throw new ConflictException(
        `Impossible de supprimer la NoteEtudiant ${id} : un historique existe.`,
      );
    }

    await this.prisma.$transaction(async (tx) => {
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

  private async findRowOrThrow(id: string): Promise<NoteEtudiantRow> {
    const row = await this.prisma.noteEtudiant.findUnique({
      where: { id },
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
