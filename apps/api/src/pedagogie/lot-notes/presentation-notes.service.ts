import { ConflictException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import {
  CategorieNotification,
  EtapeCircuitNotes,
  Prisma,
  ReponsePresentationNotes,
  SessionNotes,
  TypeEpreuve,
} from '@prisma/client';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { AuditService } from '../../common/audit/audit.service';
import type { PaginationDto, PaginationMetaDto } from '../../common/dto/pagination.dto';
import { PrismaService } from '../../database/prisma/prisma.service';
import { NotificationsService } from '../../notifications/notifications.service';
import type { ConfigCircuitNotes } from './circuit-notes.config';
import {
  CONFIG_CIRCUIT_NOTES,
  LOT_CONTEXTE_SELECT,
  type LotContexte,
  titulaireDuLot,
} from './decideurs-circuit-notes.service';
import type { ListPresentationQueryDto } from './dto/list-presentation-query.dto';
import type {
  EtatPresentationResponseDto,
  PaginatedPresentationsEtudiantResponseDto,
  PresentationEtudiantResponseDto,
} from './dto/presentation-notes.response.dto';
import type { RepondrePresentationDto, TraiterContestationDto } from './dto/presentation-notes.dto';
import { LotNotesService } from './lot-notes.service';
import { type CleLotNotes, cleLotDeNote, filtreNotesDuLot } from './verrou-notes';

type Appelant = Pick<AuthenticatedUser, 'id' | 'roles'>;

const JOUR_MS = 24 * 60 * 60 * 1000;

/**
 * Rôles qui consultent l'état de la présentation de tout lot. Le département
 * et la section (CHEF_DEPARTEMENT, SECRETAIRE_DEPARTEMENT, CHEF_SECTION) le
 * consultent dans leur périmètre (B-03), l'enseignant pour ses propres cours.
 */
export const ROLES_PRESENTATION_SANS_RESTRICTION = ['ADMIN', 'DGA_ETUDES', 'DIRECTEUR_GENERAL'];

/** Ordre d'affichage des épreuves. */
const ORDRE_EPREUVES: Record<TypeEpreuve, number> = {
  [TypeEpreuve.CC]: 0,
  [TypeEpreuve.TP]: 1,
  [TypeEpreuve.EXAMEN]: 2,
  [TypeEpreuve.RATTRAPAGE]: 3,
};

/** Résumé d'une présentation, consigné dans l'audit de la décision qui l'ouvre ou la clôt. */
export type ResumePresentation = Record<string, unknown>;

/**
 * Présentation des notes aux étudiants avant la section (chantier N-02b).
 *
 * Source : entretien Groupe 3 (chefs de département, 05/08/2026, unanime),
 * repris dans REGLES_IMPLEMENTATION § 6.1 : après la saisie et avant l'étape
 * section, l'enseignant présente les notes aux étudiants ; leur validation, ou
 * l'absence de réaction dans un délai configurable, est tracée.
 *
 * Déroulé :
 * 1. la soumission du lot par le titulaire (approbation à la saisie) le fait
 *    passer à PRESENTATION_ETUDIANTS et ouvre une présentation : une réponse
 *    EN_ATTENTE par étudiant noté du lot, échéance à `delaiPresentationJours`,
 *    étudiants notifiés. Les notes restent verrouillées (N-02) ;
 * 2. chaque étudiant consulte SES notes du lot et répond une fois : VALIDE,
 *    ou CONTESTE avec un motif (le titulaire est notifié, sans le motif) ;
 * 3. le titulaire traite chaque contestation par une réponse écrite, ou
 *    renvoie le lot en saisie pour corriger (la présentation est alors
 *    interrompue ; une nouvelle s'ouvre à la soumission suivante) ;
 * 4. la transmission à la section (approbation à la présentation) n'est
 *    recevable que sans contestation non traitée, et après l'échéance sauf si
 *    tous les étudiants ont déjà répondu. Les étudiants sans réponse passent
 *    alors à SANS_REACTION (trace de l'absence de réaction).
 *
 * HYPOTHÈSES DE PREMIÈRE VERSION, à confirmer :
 * - durée du délai (configuration, 7 jours par défaut) ;
 * - une contestation traitée par l'enseignant ne bloque plus la transmission ;
 *   l'étudiant n'a pas de second recours à ce stade (la réclamation après
 *   publication relève de N-05) ;
 * - pas de réponse après l'échéance ;
 * - un lot renvoyé de la section à la présentation n'est pas présenté de
 *   nouveau (ses notes n'ont pas changé) : la présentation close suffit.
 *
 * Les écritures étudiantes lisent la ligne du lot `FOR SHARE`, comme la saisie
 * des notes (N-02) : une transmission concurrente (UPDATE du lot) attend leur
 * fin, et inversement. Aucun réessai automatique.
 */
@Injectable()
export class PresentationNotesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly lots: LotNotesService,
    @Inject(CONFIG_CIRCUIT_NOTES) private readonly config: ConfigCircuitNotes,
  ) {}

  // ── Dans la transaction d'une décision du circuit ───────────────────────────

  /**
   * Ouvre la présentation d'un lot qui vient d'être soumis : une réponse
   * EN_ATTENTE par étudiant noté du lot, étudiants notifiés.
   */
  async ouvrir(
    tx: Prisma.TransactionClient,
    lot: LotContexte,
    maintenant: Date,
    acteurId: string,
  ): Promise<ResumePresentation> {
    const lignes = await tx.noteEtudiant.findMany({
      where: filtreNotesDuLot(lot),
      distinct: ['inscriptionId'],
      select: { inscription: { select: { etudiant: { select: { id: true, userId: true } } } } },
    });
    const etudiants = [
      ...new Map(lignes.map((l) => [l.inscription.etudiant.id, l.inscription.etudiant])).values(),
    ];

    const precedente = await tx.presentationLotNotes.aggregate({
      where: { lotId: lot.id },
      _max: { numero: true },
    });
    const numero = (precedente._max.numero ?? 0) + 1;
    const echeance = new Date(maintenant.getTime() + this.config.delaiPresentationJours * JOUR_MS);

    const presentation = await tx.presentationLotNotes.create({
      data: { lotId: lot.id, numero, ouverteLe: maintenant, echeance, nombreEtudiants: etudiants.length },
      select: { id: true },
    });
    if (etudiants.length > 0) {
      await tx.reponsePresentationEtudiant.createMany({
        data: etudiants.map((e) => ({ presentationId: presentation.id, etudiantId: e.id })),
      });
      await this.notifications.notifier(
        tx,
        {
          destinataireIds: etudiants.map((e) => e.userId),
          categorie: CategorieNotification.VALIDATION_NOTES,
          titre: 'Notes à vérifier',
          message:
            `Vos notes du cours ${designationLot(lot)} vous sont présentées avant leur transmission à ` +
            `la section. Validez-les ou contestez-les avant le ${dateFr(echeance)}.`,
          lien: '/etudiant/presentations-notes',
          entity: 'LotNotes',
          entityId: lot.id,
        },
        acteurId,
      );
    }

    return {
      presentationId: presentation.id,
      numero,
      echeance: echeance.toISOString(),
      nombreEtudiants: etudiants.length,
    };
  }

  /**
   * Conditions de la transmission à la section, puis clôture de la
   * présentation : les réponses encore en attente passent à SANS_REACTION.
   * Lève 409 si la transmission n'est pas recevable (la transaction de la
   * décision est alors annulée).
   */
  async cloturerPourTransmission(
    tx: Prisma.TransactionClient,
    lot: LotContexte,
    maintenant: Date,
  ): Promise<ResumePresentation> {
    const presentation = await this.derniere(tx, lot.id);
    // Lot entré dans le circuit avant N-02b : aucune présentation à clore.
    if (!presentation) return { presentation: null };
    // Lot renvoyé de la section : sa présentation est déjà close.
    if (presentation.clotureeLe) return { numero: presentation.numero, dejaCloturee: true };

    const nonTraitees = await tx.reponsePresentationEtudiant.count({
      where: { presentationId: presentation.id, reponse: ReponsePresentationNotes.CONTESTE, traiteeLe: null },
    });
    if (nonTraitees > 0) {
      throw new ConflictException(
        `${nonTraitees} contestation(s) d'étudiant non traitée(s) : répondez-y, ou renvoyez le lot en ` +
          'saisie pour corriger les notes, avant de le transmettre à la section.',
      );
    }
    const toutesRecues =
      presentation.nombreValidees + presentation.nombreContestees >= presentation.nombreEtudiants;
    if (!toutesRecues && maintenant < presentation.echeance) {
      throw new ConflictException(
        `Le délai de réaction des étudiants court jusqu'au ${dateFr(presentation.echeance)} et tous ` +
          "n'ont pas répondu : le lot ne peut pas encore être transmis à la section.",
      );
    }

    const sansReaction = await tx.reponsePresentationEtudiant.updateMany({
      where: { presentationId: presentation.id, reponse: ReponsePresentationNotes.EN_ATTENTE },
      data: { reponse: ReponsePresentationNotes.SANS_REACTION, reponduLe: maintenant },
    });
    await tx.presentationLotNotes.update({
      where: { id: presentation.id },
      data: { clotureeLe: maintenant, nombreSansReaction: sansReaction.count, transmise: true },
    });

    return {
      numero: presentation.numero,
      nombreEtudiants: presentation.nombreEtudiants,
      nombreValidees: presentation.nombreValidees,
      nombreContestees: presentation.nombreContestees,
      nombreSansReaction: sansReaction.count,
    };
  }

  /**
   * Interrompt la présentation ouverte d'un lot rejeté ou renvoyé en saisie :
   * les réponses en attente le restent, sans être comptées comme absence de
   * réaction (la présentation n'est pas allée à son terme).
   */
  async interrompre(
    tx: Prisma.TransactionClient,
    lot: LotContexte,
    maintenant: Date,
  ): Promise<ResumePresentation | null> {
    const presentation = await this.derniere(tx, lot.id);
    if (!presentation || presentation.clotureeLe) return null;
    const enAttente = await tx.reponsePresentationEtudiant.count({
      where: { presentationId: presentation.id, reponse: ReponsePresentationNotes.EN_ATTENTE },
    });
    await tx.presentationLotNotes.update({
      where: { id: presentation.id },
      data: { clotureeLe: maintenant, nombreSansReaction: enAttente, transmise: false },
    });
    return { numero: presentation.numero, interrompue: true };
  }

  // ── Étudiant ────────────────────────────────────────────────────────────────

  /**
   * Présentations ouvertes qui concernent l'étudiant appelant, avec SES notes
   * du lot et sa réponse. Notes non publiées : consultation journalisée.
   */
  async mesPresentations(
    query: PaginationDto,
    user: Appelant,
  ): Promise<PaginatedPresentationsEtudiantResponseDto> {
    const etudiant = await this.prisma.etudiant.findUnique({
      where: { userId: user.id },
      select: { id: true },
    });
    if (!etudiant) return { data: [], meta: buildMeta(0, query) };

    const where: Prisma.ReponsePresentationEtudiantWhereInput = {
      etudiantId: etudiant.id,
      presentation: { clotureeLe: null, lot: { etapeCourante: EtapeCircuitNotes.PRESENTATION_ETUDIANTS } },
    };
    const [lignes, total] = await Promise.all([
      this.prisma.reponsePresentationEtudiant.findMany({
        where,
        select: REPONSE_ETUDIANT_SELECT,
        orderBy: [{ presentation: { echeance: 'asc' } }, { id: 'asc' }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.reponsePresentationEtudiant.count({ where }),
    ]);

    const notes =
      lignes.length === 0
        ? []
        : await this.prisma.noteEtudiant.findMany({
            where: {
              AND: [
                { inscription: { etudiantId: etudiant.id } },
                { OR: lignes.map((l) => filtreNotesDuLot(l.presentation.lot)) },
              ],
            },
            select: NOTE_SELECT,
          });
    const notesParLot = grouper(notes, (n) => cleTexte(cleLotDeNote(n.epreuve, n.inscription)));

    await this.audit.recordConsultation(this.prisma, {
      entity: 'Etudiant',
      entityId: etudiant.id,
      actorId: user.id,
      details: { objet: 'presentations-notes', page: query.page, limit: query.limit, lignes: lignes.length },
    });

    return {
      data: lignes.map((l) =>
        versPresentationEtudiant(l, notesParLot.get(cleTexte(l.presentation.lot)) ?? []),
      ),
      meta: buildMeta(total, query),
    };
  }

  /** Réponse de l'étudiant à la présentation : une seule fois, avant l'échéance. */
  async repondre(
    reponseId: string,
    dto: RepondrePresentationDto,
    user: Appelant,
  ): Promise<PresentationEtudiantResponseDto> {
    const ligne = await this.prisma.reponsePresentationEtudiant.findUnique({
      where: { id: reponseId },
      select: {
        etudiant: { select: { userId: true } },
        presentation: { select: { id: true, lotId: true } },
      },
    });
    // Réponse d'un autre étudiant : 404, son existence n'est pas révélée.
    if (!ligne || ligne.etudiant.userId !== user.id) {
      throw new NotFoundException(`Présentation de notes introuvable (id: ${reponseId})`);
    }
    const contestation = dto.reponse === ReponsePresentationNotes.CONTESTE;
    const motif = contestation ? dto.motif?.trim() || null : null;
    if (contestation && !motif) {
      // Déjà contrôlé par le DTO ; garde-fou pour un appel interne.
      throw new ConflictException('Une contestation doit être motivée.');
    }

    await this.prisma.$transaction(async (tx) => {
      const maintenant = new Date();
      const etape = await lireEtapeDuLot(tx, ligne.presentation.lotId);
      const presentation = await tx.presentationLotNotes.findUniqueOrThrow({
        where: { id: ligne.presentation.id },
        select: { clotureeLe: true, echeance: true },
      });
      if (etape !== EtapeCircuitNotes.PRESENTATION_ETUDIANTS || presentation.clotureeLe) {
        throw new ConflictException(
          'La présentation de ces notes est close : elle ne reçoit plus de réponse.',
        );
      }
      if (maintenant > presentation.echeance) {
        throw new ConflictException(
          `Le délai de réaction a expiré le ${dateFr(presentation.echeance)} : la réponse n'est plus possible.`,
        );
      }

      const { count } = await tx.reponsePresentationEtudiant.updateMany({
        where: { id: reponseId, reponse: ReponsePresentationNotes.EN_ATTENTE },
        data: { reponse: dto.reponse, motif, reponduLe: maintenant },
      });
      if (count === 0) {
        throw new ConflictException(
          'Vous avez déjà répondu à cette présentation : la réponse est définitive.',
        );
      }
      await tx.presentationLotNotes.update({
        where: { id: ligne.presentation.id },
        data: contestation ? { nombreContestees: { increment: 1 } } : { nombreValidees: { increment: 1 } },
      });

      // Le motif reste dans la réponse, pas dans le journal.
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'ReponsePresentationEtudiant',
        entityId: reponseId,
        actorId: user.id,
        details: {
          presentationId: ligne.presentation.id,
          lotId: ligne.presentation.lotId,
          reponse: dto.reponse,
        },
      });

      if (contestation) {
        const lot = await tx.lotNotes.findUniqueOrThrow({
          where: { id: ligne.presentation.lotId },
          select: LOT_CONTEXTE_SELECT,
        });
        await this.notifications.notifier(
          tx,
          {
            destinataireIds: [titulaireDuLot(lot)],
            categorie: CategorieNotification.VALIDATION_NOTES,
            titre: 'Contestation de notes',
            message:
              `Un étudiant conteste ses notes du lot ${designationLot(lot)}. La contestation doit être ` +
              'traitée avant la transmission du lot à la section.',
            lien: `/pedagogie/lots-notes/${lot.id}/presentation`,
            entity: 'LotNotes',
            entityId: lot.id,
          },
          user.id,
        );
      }
    });

    return this.lireReponseEtudiant(reponseId);
  }

  // ── Enseignant et encadrement ───────────────────────────────────────────────

  /**
   * État de la dernière présentation d'un lot et réponses des étudiants
   * (paginées, filtrables par réponse). Sans les valeurs des notes ; les
   * motifs des contestations y figurent : consultation journalisée.
   */
  async etat(
    lotId: string,
    query: ListPresentationQueryDto,
    user: Appelant,
  ): Promise<EtatPresentationResponseDto> {
    const lot = await this.lots.findResumeDansPerimetre(lotId, user, ROLES_PRESENTATION_SANS_RESTRICTION);
    const presentation = await this.derniere(this.prisma, lotId);
    if (!presentation) return { lot, data: [], meta: buildMeta(0, query) };

    const where: Prisma.ReponsePresentationEtudiantWhereInput = {
      presentationId: presentation.id,
      ...(query.reponse ? { reponse: query.reponse } : {}),
    };
    const [lignes, total] = await Promise.all([
      this.prisma.reponsePresentationEtudiant.findMany({
        where,
        select: {
          id: true,
          reponse: true,
          motif: true,
          reponduLe: true,
          traiteeLe: true,
          traitement: true,
          etudiant: {
            select: {
              id: true,
              matriculeUnique: true,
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
      this.prisma.reponsePresentationEtudiant.count({ where }),
    ]);

    await this.audit.recordConsultation(this.prisma, {
      entity: 'LotNotes',
      entityId: lotId,
      actorId: user.id,
      details: {
        objet: 'presentation',
        numero: presentation.numero,
        filtre: query.reponse ?? null,
        page: query.page,
        lignes: lignes.length,
      },
    });

    return {
      lot,
      data: lignes.map((l) => ({
        reponseId: l.id,
        etudiantId: l.etudiant.id,
        matricule: l.etudiant.matriculeUnique,
        nom: l.etudiant.utilisateur.nom,
        prenom: l.etudiant.utilisateur.prenom,
        reponse: l.reponse,
        motif: l.motif,
        reponduLe: l.reponduLe,
        traiteeLe: l.traiteeLe,
        traitement: l.traitement,
      })),
      meta: buildMeta(total, query),
    };
  }

  /**
   * Réponse écrite du titulaire du cours à une contestation de la
   * présentation ouverte. Seul le titulaire la traite (il est l'auteur des
   * notes) ; l'étudiant est notifié.
   */
  async traiterContestation(
    lotId: string,
    reponseId: string,
    dto: TraiterContestationDto,
    user: Appelant,
  ): Promise<{ reponseId: string; traiteeLe: Date }> {
    const lot = await this.prisma.lotNotes.findUnique({ where: { id: lotId }, select: LOT_CONTEXTE_SELECT });
    if (!lot) throw new NotFoundException(`Lot de notes introuvable (id: ${lotId})`);
    if (!user.roles.includes('ENSEIGNANT') || titulaireDuLot(lot) !== user.id) {
      throw new ForbiddenException(
        'Seul l’enseignant titulaire du cours traite les contestations de ses notes.',
      );
    }
    const traitement = dto.traitement.trim();

    return this.prisma.$transaction(async (tx) => {
      const maintenant = new Date();
      const etape = await lireEtapeDuLot(tx, lotId);
      const presentation = await this.derniere(tx, lotId);
      if (etape !== EtapeCircuitNotes.PRESENTATION_ETUDIANTS || !presentation || presentation.clotureeLe) {
        throw new ConflictException("Le lot n'est pas en cours de présentation aux étudiants.");
      }

      const ligne = await tx.reponsePresentationEtudiant.findFirst({
        where: { id: reponseId, presentationId: presentation.id },
        select: { etudiant: { select: { userId: true } } },
      });
      if (!ligne)
        throw new NotFoundException(`Réponse introuvable dans la présentation en cours (id: ${reponseId})`);

      const { count } = await tx.reponsePresentationEtudiant.updateMany({
        where: { id: reponseId, reponse: ReponsePresentationNotes.CONTESTE, traiteeLe: null },
        data: { traiteeLe: maintenant, traitement, traiteParId: user.id },
      });
      if (count === 0) {
        throw new ConflictException("Cette réponse n'est pas une contestation en attente de traitement.");
      }

      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'ReponsePresentationEtudiant',
        entityId: reponseId,
        actorId: user.id,
        details: { presentationId: presentation.id, lotId, traitement: 'CONTESTATION_TRAITEE' },
      });
      await this.notifications.notifier(
        tx,
        {
          destinataireIds: [ligne.etudiant.userId],
          categorie: CategorieNotification.VALIDATION_NOTES,
          titre: 'Contestation traitée',
          message: `L'enseignant a répondu à votre contestation des notes du cours ${designationLot(lot)}.`,
          lien: '/etudiant/presentations-notes',
          entity: 'LotNotes',
          entityId: lotId,
        },
        user.id,
      );
      return { reponseId, traiteeLe: maintenant };
    });
  }

  // ── Helpers ─────────────────────────────────────────────────────────────────

  private derniere(client: PrismaService | Prisma.TransactionClient, lotId: string) {
    return client.presentationLotNotes.findFirst({
      where: { lotId },
      orderBy: { numero: 'desc' },
      select: {
        id: true,
        numero: true,
        echeance: true,
        clotureeLe: true,
        nombreEtudiants: true,
        nombreValidees: true,
        nombreContestees: true,
      },
    });
  }

  private async lireReponseEtudiant(reponseId: string): Promise<PresentationEtudiantResponseDto> {
    const ligne = await this.prisma.reponsePresentationEtudiant.findUniqueOrThrow({
      where: { id: reponseId },
      select: REPONSE_ETUDIANT_SELECT,
    });
    const notes = await this.prisma.noteEtudiant.findMany({
      where: {
        AND: [filtreNotesDuLot(ligne.presentation.lot), { inscription: { etudiantId: ligne.etudiantId } }],
      },
      select: NOTE_SELECT,
    });
    return versPresentationEtudiant(ligne, notes);
  }
}

const NOTE_SELECT = {
  noteBrute: true,
  epreuve: { select: { type: true, coursClasseId: true } },
  inscription: { select: { anneeId: true } },
} satisfies Prisma.NoteEtudiantSelect;

type NoteRow = Prisma.NoteEtudiantGetPayload<{ select: typeof NOTE_SELECT }>;

const REPONSE_ETUDIANT_SELECT = {
  id: true,
  etudiantId: true,
  reponse: true,
  motif: true,
  reponduLe: true,
  traiteeLe: true,
  traitement: true,
  presentation: {
    select: {
      id: true,
      numero: true,
      echeance: true,
      lot: {
        select: {
          id: true,
          coursClasseId: true,
          anneeId: true,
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
    },
  },
} satisfies Prisma.ReponsePresentationEtudiantSelect;

type ReponseEtudiantRow = Prisma.ReponsePresentationEtudiantGetPayload<{
  select: typeof REPONSE_ETUDIANT_SELECT;
}>;

function versPresentationEtudiant(l: ReponseEtudiantRow, notes: NoteRow[]): PresentationEtudiantResponseDto {
  const lot = l.presentation.lot;
  return {
    reponseId: l.id,
    lotId: lot.id,
    numero: l.presentation.numero,
    coursCode: lot.coursClasse.cours.codeCours,
    coursTitre: lot.coursClasse.cours.titre,
    classeLibelle: lot.coursClasse.classe.libelle,
    anneeLibelle: lot.anneeUniversitaire.libelle,
    session: lot.session,
    echeance: l.presentation.echeance,
    reponse: l.reponse,
    motif: l.motif,
    reponduLe: l.reponduLe,
    traiteeLe: l.traiteeLe,
    traitement: l.traitement,
    notes: notes
      .map((n) => ({ epreuveType: n.epreuve.type, note: Number(n.noteBrute) }))
      .sort((a, b) => ORDRE_EPREUVES[a.epreuveType] - ORDRE_EPREUVES[b.epreuveType]),
  };
}

/**
 * Lit l'étape du lot en prenant un verrou partagé sur sa ligne (même principe
 * que `verifierSaisieOuverte`, N-02) : une transition concurrente attend la
 * fin de cette transaction.
 */
async function lireEtapeDuLot(tx: Prisma.TransactionClient, lotId: string): Promise<string | null> {
  const lignes = await tx.$queryRaw<Array<{ etape: string }>>`
    SELECT "etapeCourante"::text AS "etape" FROM "LotNotes" WHERE "id" = ${lotId} FOR SHARE`;
  return lignes[0]?.etape ?? null;
}

/** Désignation du lot : cours, classe, année, session (sans donnée d'étudiant). */
function designationLot(lot: LotContexte): string {
  const cours = lot.coursClasse.cours;
  const session = lot.session === SessionNotes.RATTRAPAGE ? 'session de rattrapage' : 'session normale';
  const titreCours = cours.titre.length > 150 ? `${cours.titre.slice(0, 149)}…` : cours.titre;
  return (
    `${cours.codeCours} — ${titreCours} (${lot.coursClasse.classe.libelle}, ` +
    `${lot.anneeUniversitaire.libelle}, ${session})`
  );
}

/** Date et heure lisibles, en UTC (heure de Conakry). */
function dateFr(date: Date): string {
  return `${date.toISOString().slice(0, 16).replace('T', ' à ')} UTC`;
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

function buildMeta(total: number, query: PaginationDto): PaginationMetaDto {
  return {
    total,
    page: query.page,
    limit: query.limit,
    totalPages: Math.max(1, Math.ceil(total / query.limit)),
  };
}
