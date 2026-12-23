import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { CategorieNotification, EtapeCircuitNotes, Prisma, SessionNotes, StatutReclamationNotes } from '@prisma/client';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { AuditService } from '../../common/audit/audit.service';
import { CONSULTATION_SANS_PERIMETRE } from '../../common/audit/audit.types';
import type { PaginationDto, PaginationMetaDto } from '../../common/dto/pagination.dto';
import { PrismaService } from '../../database/prisma/prisma.service';
import { NotificationsService } from '../../notifications/notifications.service';
import {
  DecideursCircuitNotesService,
  LOT_CONTEXTE_SELECT,
  type LotContexte,
} from '../lot-notes/decideurs-circuit-notes.service';
import { LotNotesService } from '../lot-notes/lot-notes.service';
import { filtreNotesDuLot } from '../lot-notes/verrou-notes';
import type {
  CreerReclamationNotesDto,
  DeciderReclamationNotesDto,
  ListReclamationsNotesQueryDto,
} from './dto/reclamations-notes.dto';
import type {
  EtatReclamationsLotResponseDto,
  PaginatedReclamationsNotesResponseDto,
  ReclamationNotesDetailResponseDto,
  ReclamationNotesResponseDto,
} from './dto/reclamations-notes.response.dto';
import { type ConfigReclamationsNotes, echeanceReclamation } from './reclamations-notes.config';

/** Jeton d'injection de la configuration (`configuration.ts` → `reclamationsNotes`). */
export const CONFIG_RECLAMATIONS_NOTES = Symbol('CONFIG_RECLAMATIONS_NOTES');

/**
 * Étape du circuit dont les rôles instruisent les réclamations : la section
 * (sources : diagnostic, Figure 7 — « section : réclamations » ;
 * ANALYSE_ENTRETIENS § 4.1 — la section traite les contestations). Les rôles
 * sont donc ceux de `CIRCUIT_NOTES_ROLES_SECTION` (défaut : CHEF_SECTION),
 * avec les mêmes règles de périmètre et de séparation des rôles qu'une
 * décision du circuit (le titulaire du cours n'instruit pas).
 */
export const ETAPE_INSTRUCTION_RECLAMATIONS = EtapeCircuitNotes.SECTION;

/**
 * Lecture de toutes les réclamations, sans décider : DGA Études (commission
 * pédagogique, assurance qualité sur l'ensemble des départements).
 */
export const ROLES_SUPERVISION_RECLAMATIONS = ['DGA_ETUDES'];

/**
 * Lecture de l'état de la période de réclamation de tout lot publié (aucune
 * donnée nominative) : DGA Études, Directeur général, Scolarité (clôture des
 * résultats avant relevés). Les autres rôles autorisés par la route y
 * accèdent dans leur périmètre (B-03) ou pour leurs propres cours.
 */
export const ROLES_ETAT_SANS_RESTRICTION = ['DGA_ETUDES', 'DIRECTEUR_GENERAL', 'SCOLARITE'];

const RECLAMATION_SELECT = {
  id: true,
  lotId: true,
  etudiantId: true,
  motif: true,
  statut: true,
  deposeeLe: true,
  decideeLe: true,
  motifDecision: true,
  version: true,
  lot: {
    select: {
      session: true,
      coursClasse: {
        select: {
          cours: { select: { codeCours: true, titre: true } },
          classe: { select: { libelle: true } },
        },
      },
      anneeUniversitaire: { select: { libelle: true } },
    },
  },
  etudiant: {
    select: { matriculeUnique: true, userId: true, utilisateur: { select: { nom: true, prenom: true } } },
  },
  note: { select: { id: true, noteBrute: true, epreuve: { select: { type: true } } } },
} satisfies Prisma.ReclamationNotesSelect;

const RECLAMATION_DETAIL_SELECT = {
  ...RECLAMATION_SELECT,
  evenements: {
    orderBy: { createdAt: 'asc' },
    select: { statut: true, acteurId: true, commentaire: true, createdAt: true },
  },
} satisfies Prisma.ReclamationNotesSelect;

type ReclamationRow = Prisma.ReclamationNotesGetPayload<{ select: typeof RECLAMATION_SELECT }>;
type ReclamationDetailRow = Prisma.ReclamationNotesGetPayload<{ select: typeof RECLAMATION_DETAIL_SELECT }>;

type Appelant = Pick<AuthenticatedUser, 'id' | 'roles'>;

/**
 * Réclamations sur les notes publiées (chantier N-05, REGLES § 6.1).
 *
 * - Dépôt par l'étudiant, pendant la période ouverte à la publication du lot
 *   (`reclamations-notes.config.ts`), sur un lot qui lui a été communiqué
 *   (`CommunicationNotesEtudiant`), éventuellement sur une note précise.
 *   HYPOTHÈSE : une seule réclamation non instruite à la fois par étudiant et
 *   par lot ; une nouvelle réclamation reste possible après décision, tant que
 *   la période est ouverte.
 * - Instruction et décision (FONDEE / NON_FONDEE, motivée) par la section ;
 *   la décision reste possible après l'échéance (seul le dépôt est borné).
 * - Aucune note n'est modifiée : une réclamation fondée attend une correction
 *   formelle (N-06) ; l'approbation d'une correction qui la cite la fait
 *   passer à CORRIGEE (`CorrectionNotesService`).
 * - Clôture des résultats : état CALCULÉ (aucune action), atteint quand la
 *   période est terminée et qu'aucune réclamation n'est à instruire ni fondée
 *   en attente de correction.
 *
 * Chaque transition écrit une ligne d'historique (`EvenementReclamationNotes`)
 * et une entrée d'audit, et notifie l'autre partie, dans la même transaction.
 * Aucun réessai automatique. Les lectures nominatives sont journalisées.
 */
@Injectable()
export class ReclamationsNotesService {
  private readonly logger = new Logger(ReclamationsNotesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly decideurs: DecideursCircuitNotesService,
    private readonly lots: LotNotesService,
    @Inject(CONFIG_RECLAMATIONS_NOTES) private readonly config: ConfigReclamationsNotes,
  ) {}

  /** Rôles qui instruisent (garde des routes de la section). */
  rolesInstruction(): readonly string[] {
    return this.decideurs.rolesEtape(ETAPE_INSTRUCTION_RECLAMATIONS);
  }

  // ── Étudiant ──────────────────────────────────────────────────────────────

  async deposer(dto: CreerReclamationNotesDto, user: Appelant): Promise<ReclamationNotesDetailResponseDto> {
    const etudiantId = await this.etudiantDe(user);
    if (!etudiantId) throw new ForbiddenException('Aucune fiche étudiant n’est liée à votre compte.');

    // Un lot qui ne lui a pas été communiqué répond 404, comme un lot inexistant.
    const communication = await this.prisma.communicationNotesEtudiant.findUnique({
      where: { lotId_etudiantId: { lotId: dto.lotId, etudiantId } },
      select: { id: true },
    });
    if (!communication) throw this.lotIntrouvable(dto.lotId);

    const lot = await this.prisma.lotNotes.findUnique({
      where: { id: dto.lotId },
      select: { ...LOT_CONTEXTE_SELECT, publieLe: true },
    });
    if (!lot) throw this.lotIntrouvable(dto.lotId);
    if (lot.etapeCourante !== EtapeCircuitNotes.PUBLIE || !lot.publieLe) {
      throw new ConflictException("Le lot n'est pas publié : aucune réclamation n'est recevable.");
    }
    const echeance = echeanceReclamation(lot.publieLe, this.config);
    if (Date.now() >= echeance.getTime()) {
      throw new ConflictException(
        `La période de réclamation de ce lot est close depuis le ${echeance.toISOString()}.`,
      );
    }

    if (dto.noteId) {
      const note = await this.prisma.noteEtudiant.findFirst({
        where: { id: dto.noteId, AND: [filtreNotesDuLot(lot), { inscription: { etudiantId } }] },
        select: { id: true },
      });
      if (!note) throw new NotFoundException('Note introuvable parmi vos notes de ce lot.');
    }

    const id = await this.prisma.$transaction(async (tx) => {
      // Verrou de la communication (étudiant, lot) : deux dépôts simultanés du
      // même étudiant sur le même lot sont sérialisés, le second voit le premier.
      await tx.$queryRaw`
        SELECT "id" FROM "CommunicationNotesEtudiant" WHERE "id" = ${communication.id} FOR UPDATE`;
      const enCours = await tx.reclamationNotes.findFirst({
        where: { lotId: lot.id, etudiantId, statut: StatutReclamationNotes.DEPOSEE },
        select: { id: true },
      });
      if (enCours) {
        throw new ConflictException(
          `Une réclamation sur ce lot est déjà en cours d'instruction (id: ${enCours.id}).`,
        );
      }

      const reclamation = await tx.reclamationNotes.create({
        data: { lotId: lot.id, etudiantId, noteId: dto.noteId ?? null, motif: dto.motif },
        select: { id: true },
      });
      await tx.evenementReclamationNotes.create({
        data: { reclamationId: reclamation.id, statut: StatutReclamationNotes.DEPOSEE, acteurId: user.id },
      });
      await this.audit.record(tx, {
        action: 'CREATE',
        entity: 'ReclamationNotes',
        entityId: reclamation.id,
        actorId: user.id,
        details: { lotId: lot.id, etudiantId, noteId: dto.noteId ?? null },
      });

      const instructeurs = await this.decideurs.destinataires(tx, lot, ETAPE_INSTRUCTION_RECLAMATIONS);
      if (instructeurs.length === 0) {
        this.logger.warn(
          `Réclamation ${reclamation.id} sur le lot ${lot.id} : aucun compte de la section n'est désigné ` +
            'pour l’instruire.',
        );
      } else {
        await this.notifications.notifier(
          tx,
          {
            destinataireIds: instructeurs,
            categorie: CategorieNotification.VALIDATION_NOTES,
            titre: 'Réclamation sur des notes publiées',
            message: `Une réclamation a été déposée sur le lot de notes ${objetLot(lot)} ; elle est à instruire.`,
            lien: `/pedagogie/reclamations-notes/${reclamation.id}`,
            entity: 'ReclamationNotes',
            entityId: reclamation.id,
          },
          user.id,
        );
      }
      return reclamation.id;
    });

    this.logger.log(`Réclamation ${id} déposée sur le lot ${lot.id} par ${user.id}`);
    return this.lireDetail(id);
  }

  /** Réclamations de l'étudiant appelant, les plus récentes d'abord. */
  async mesReclamations(query: PaginationDto, user: Appelant): Promise<PaginatedReclamationsNotesResponseDto> {
    const etudiantId = await this.etudiantDe(user);
    if (!etudiantId) return { data: [], meta: buildMeta(0, query) };

    const where: Prisma.ReclamationNotesWhereInput = { etudiantId };
    const [rows, total] = await Promise.all([
      this.prisma.reclamationNotes.findMany({
        where,
        select: RECLAMATION_SELECT,
        orderBy: [{ deposeeLe: 'desc' }, { id: 'asc' }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.reclamationNotes.count({ where }),
    ]);
    await this.audit.recordConsultation(this.prisma, {
      entity: 'Etudiant',
      entityId: etudiantId,
      actorId: user.id,
      details: { objet: 'reclamations-notes', page: query.page, limit: query.limit, lignes: rows.length },
    });
    return { data: rows.map(versDto), meta: buildMeta(total, query) };
  }

  // ── Section et supervision ────────────────────────────────────────────────

  /**
   * Réclamations des lots couverts par l'appelant au titre de l'instruction
   * (section, périmètre B-03, hors ses propres cours), ou de toutes pour la
   * supervision (DGA Études). Les plus anciennes d'abord.
   */
  async lister(
    query: ListReclamationsNotesQueryDto,
    user: Appelant,
  ): Promise<PaginatedReclamationsNotesResponseDto> {
    const supervision = user.roles.some((role) => ROLES_SUPERVISION_RECLAMATIONS.includes(role));
    const filtreLot = supervision
      ? {}
      : await this.decideurs.filtreCouvertureEtape(user, ETAPE_INSTRUCTION_RECLAMATIONS);
    if (!filtreLot) return { data: [], meta: buildMeta(0, query) };

    const where: Prisma.ReclamationNotesWhereInput = {
      statut: query.statut,
      lotId: query.lotId,
      ...(Object.keys(filtreLot).length > 0 ? { lot: filtreLot } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.reclamationNotes.findMany({
        where,
        select: RECLAMATION_SELECT,
        orderBy: [{ deposeeLe: 'asc' }, { id: 'asc' }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.reclamationNotes.count({ where }),
    ]);
    await this.audit.recordConsultation(this.prisma, {
      entity: 'ReclamationNotes',
      entityId: query.lotId ?? CONSULTATION_SANS_PERIMETRE,
      actorId: user.id,
      details: { statut: query.statut ?? null, page: query.page, limit: query.limit, lignes: rows.length },
    });
    return { data: rows.map(versDto), meta: buildMeta(total, query) };
  }

  /**
   * Détail d'une réclamation avec son historique : l'étudiant auteur, la
   * section habilitée sur le lot, la supervision. 404 pour tout autre compte
   * (l'existence n'est pas révélée).
   */
  async findOne(id: string, user: Appelant): Promise<ReclamationNotesDetailResponseDto> {
    const row = await this.prisma.reclamationNotes.findUnique({
      where: { id },
      // Contexte du lot (périmètre, titulaire) : il contient aussi les libellés de RECLAMATION_SELECT.
      select: { ...RECLAMATION_DETAIL_SELECT, lot: { select: LOT_CONTEXTE_SELECT } },
    });
    if (!row) throw this.reclamationIntrouvable(id);

    const auteur = user.roles.includes('ETUDIANT') && row.etudiant.userId === user.id;
    const supervision = user.roles.some((role) => ROLES_SUPERVISION_RECLAMATIONS.includes(role));
    if (!auteur && !supervision) {
      const habilitation = await this.decideurs.habilitation(user, row.lot, ETAPE_INSTRUCTION_RECLAMATIONS);
      if (!habilitation.habilite) throw this.reclamationIntrouvable(id);
    }

    await this.audit.recordConsultation(this.prisma, {
      entity: 'ReclamationNotes',
      entityId: id,
      actorId: user.id,
    });
    return versDetailDto(row);
  }

  /** Décision motivée de la section sur une réclamation déposée. */
  async decider(
    id: string,
    dto: DeciderReclamationNotesDto,
    user: Appelant,
  ): Promise<ReclamationNotesDetailResponseDto> {
    const reclamation = await this.prisma.reclamationNotes.findUnique({
      where: { id },
      select: {
        id: true,
        statut: true,
        version: true,
        etudiant: { select: { userId: true } },
        lot: { select: LOT_CONTEXTE_SELECT },
      },
    });
    if (!reclamation) throw this.reclamationIntrouvable(id);

    const habilitation = await this.decideurs.habilitation(user, reclamation.lot, ETAPE_INSTRUCTION_RECLAMATIONS);
    if (!habilitation.habilite) throw new ForbiddenException(habilitation.raison);
    if (reclamation.statut !== StatutReclamationNotes.DEPOSEE) {
      throw new ConflictException('Cette réclamation a déjà été décidée.');
    }
    if (reclamation.version !== dto.version) throw this.conflitVersion();

    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.reclamationNotes.updateMany({
        where: { id, version: dto.version, statut: StatutReclamationNotes.DEPOSEE },
        data: {
          statut: dto.decision,
          decideeLe: new Date(),
          deciderId: user.id,
          motifDecision: dto.motif,
          version: { increment: 1 },
        },
      });
      if (count === 0) throw this.conflitVersion();

      await tx.evenementReclamationNotes.create({
        data: { reclamationId: id, statut: dto.decision, acteurId: user.id, commentaire: dto.motif },
      });
      // Le motif reste dans la réclamation et son historique, pas dans le journal.
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'ReclamationNotes',
        entityId: id,
        actorId: user.id,
        details: {
          lotId: reclamation.lot.id,
          statut: dto.decision,
          role: habilitation.role,
          version: dto.version + 1,
        },
      });
      await this.notifications.notifier(
        tx,
        {
          destinataireIds: [reclamation.etudiant.userId],
          categorie: CategorieNotification.VALIDATION_NOTES,
          titre: 'Décision sur votre réclamation',
          message:
            `Votre réclamation sur le cours ${objetLot(reclamation.lot)} a été jugée ` +
            (dto.decision === StatutReclamationNotes.FONDEE
              ? 'fondée : une correction formelle de la note sera engagée.'
              : 'non fondée.') +
            ' Le motif figure dans le détail de la réclamation.',
          lien: `/etudiant/reclamations/${id}`,
          entity: 'ReclamationNotes',
          entityId: id,
        },
        user.id,
      );
    });

    this.logger.log(`Réclamation ${id} : ${dto.decision} par ${user.id}`);
    return this.lireDetail(id);
  }

  // ── Période et clôture ────────────────────────────────────────────────────

  /**
   * État de la période de réclamation d'un lot publié et clôture de ses
   * résultats. L'étudiant n'y accède que pour un lot qui lui a été communiqué,
   * sans les compteurs.
   */
  async etatLot(lotId: string, user: Appelant): Promise<EtatReclamationsLotResponseDto> {
    const personnel = user.roles.some((role) => role !== 'ETUDIANT');
    let compteurs = true;
    if (!personnel) {
      const etudiantId = await this.etudiantDe(user);
      const communication = etudiantId
        ? await this.prisma.communicationNotesEtudiant.findUnique({
            where: { lotId_etudiantId: { lotId, etudiantId } },
            select: { id: true },
          })
        : null;
      if (!communication) throw this.lotIntrouvable(lotId);
      compteurs = false;
    } else {
      // 404 hors périmètre (B-03) ; un enseignant ne voit que ses propres lots.
      await this.lots.findResumeDansPerimetre(lotId, user, ROLES_ETAT_SANS_RESTRICTION);
    }

    const lot = await this.prisma.lotNotes.findUnique({
      where: { id: lotId },
      select: { etapeCourante: true, publieLe: true },
    });
    if (!lot) throw this.lotIntrouvable(lotId);
    if (lot.etapeCourante !== EtapeCircuitNotes.PUBLIE || !lot.publieLe) {
      throw new ConflictException("Le lot n'est pas publié : la période de réclamation n'est pas ouverte.");
    }

    const groupes = await this.prisma.reclamationNotes.groupBy({
      by: ['statut'],
      where: { lotId },
      _count: { _all: true },
    });
    const nombre = (statut: StatutReclamationNotes) =>
      groupes.find((g) => g.statut === statut)?._count._all ?? 0;
    const deposees = nombre(StatutReclamationNotes.DEPOSEE);
    const fondees = nombre(StatutReclamationNotes.FONDEE);

    const echeance = echeanceReclamation(lot.publieLe, this.config);
    const periodeOuverte = Date.now() < echeance.getTime();
    return {
      lotId,
      publieLe: lot.publieLe,
      echeance,
      dureeJours: this.config.dureeJours,
      periodeOuverte,
      cloture: !periodeOuverte && deposees === 0 && fondees === 0,
      reclamations: compteurs
        ? {
            deposees,
            fondees,
            nonFondees: nombre(StatutReclamationNotes.NON_FONDEE),
            corrigees: nombre(StatutReclamationNotes.CORRIGEE),
          }
        : null,
    };
  }

  // ── Helpers ───────────────────────────────────────────────────────────────

  private async lireDetail(id: string): Promise<ReclamationNotesDetailResponseDto> {
    const row = await this.prisma.reclamationNotes.findUnique({ where: { id }, select: RECLAMATION_DETAIL_SELECT });
    if (!row) throw this.reclamationIntrouvable(id);
    return versDetailDto(row);
  }

  private async etudiantDe(user: Appelant): Promise<string | null> {
    if (!user.roles.includes('ETUDIANT')) return null;
    const etudiant = await this.prisma.etudiant.findUnique({ where: { userId: user.id }, select: { id: true } });
    return etudiant?.id ?? null;
  }

  private conflitVersion(): ConflictException {
    return new ConflictException(
      'La réclamation a été modifiée entre-temps (version ou statut différent) : rechargez-la avant de décider.',
    );
  }

  private lotIntrouvable(id: string): NotFoundException {
    return new NotFoundException(`Lot de notes introuvable (id: ${id})`);
  }

  private reclamationIntrouvable(id: string): NotFoundException {
    return new NotFoundException(`Réclamation introuvable (id: ${id})`);
  }
}

/** Désignation du lot : cours, classe, année, session (sans donnée d'étudiant). */
function objetLot(lot: LotContexte): string {
  const cours = lot.coursClasse.cours;
  const session = lot.session === SessionNotes.RATTRAPAGE ? 'session de rattrapage' : 'session normale';
  const titreCours = cours.titre.length > 150 ? `${cours.titre.slice(0, 149)}…` : cours.titre;
  return (
    `${cours.codeCours} — ${titreCours} (${lot.coursClasse.classe.libelle}, ` +
    `${lot.anneeUniversitaire.libelle}, ${session})`
  );
}

function versDto(row: ReclamationRow): ReclamationNotesResponseDto {
  return {
    id: row.id,
    lotId: row.lotId,
    coursCode: row.lot.coursClasse.cours.codeCours,
    coursTitre: row.lot.coursClasse.cours.titre,
    classeLibelle: row.lot.coursClasse.classe.libelle,
    anneeLibelle: row.lot.anneeUniversitaire.libelle,
    session: row.lot.session,
    etudiantId: row.etudiantId,
    matricule: row.etudiant.matriculeUnique,
    etudiantNom: row.etudiant.utilisateur.nom,
    etudiantPrenom: row.etudiant.utilisateur.prenom,
    noteVisee: row.note
      ? { noteId: row.note.id, epreuveType: row.note.epreuve.type, note: Number(row.note.noteBrute) }
      : null,
    motif: row.motif,
    statut: row.statut,
    deposeeLe: row.deposeeLe,
    decideeLe: row.decideeLe,
    motifDecision: row.motifDecision,
    version: row.version,
  };
}

function versDetailDto(row: ReclamationDetailRow): ReclamationNotesDetailResponseDto {
  return {
    ...versDto(row),
    evenements: row.evenements.map((e) => ({
      statut: e.statut,
      acteurId: e.acteurId,
      commentaire: e.commentaire,
      createdAt: e.createdAt,
    })),
  };
}

function buildMeta(total: number, query: PaginationDto): PaginationMetaDto {
  return {
    total,
    page: query.page,
    limit: query.limit,
    totalPages: Math.max(1, Math.ceil(total / query.limit)),
  };
}
