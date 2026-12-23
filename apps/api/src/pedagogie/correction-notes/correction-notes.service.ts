import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  CategorieNotification,
  EtapeCircuitNotes,
  Prisma,
  StatutCorrectionNotes,
  StatutReclamationNotes,
} from '@prisma/client';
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
import { ROLES_DEPOT_SANS_RESTRICTION } from '../lot-notes/publication-notes.service';
import { filtreNotesDuLot } from '../lot-notes/verrou-notes';
import {
  DeciderCorrectionNotesDto,
  DemanderCorrectionNotesDto,
  ListCorrectionsLotQueryDto,
} from './dto/correction-notes.dto';
import type {
  CorrectionNotesResponseDto,
  PaginatedCorrectionsNotesResponseDto,
} from './dto/correction-notes.response.dto';
import { HabilitationsCorrectionNotesService } from './habilitations-correction-notes.service';

type Appelant = Pick<AuthenticatedUser, 'id' | 'roles'>;

/**
 * Délai de la transaction d'une décision : une approbation écrit une ligne
 * par note corrigée et met à jour la preuve de communication de chaque
 * étudiant concerné (même borne que la publication, N-04).
 */
const DELAI_TRANSACTION_DECISION_MS = 20_000;

const CORRECTION_SELECT = {
  id: true,
  lotId: true,
  demandeurId: true,
  motif: true,
  reclamationId: true,
  statut: true,
  version: true,
  decideurId: true,
  motifDecision: true,
  decideLe: true,
  numeroRectificatif: true,
  createdAt: true,
  demandeur: { select: { nom: true, prenom: true } },
  decideur: { select: { nom: true, prenom: true } },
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
  lignes: {
    orderBy: { id: 'asc' },
    select: {
      noteEtudiantId: true,
      ancienneValeur: true,
      nouvelleValeur: true,
      noteEtudiant: {
        select: {
          epreuve: { select: { type: true } },
          inscription: {
            select: {
              etudiant: {
                select: {
                  id: true,
                  matriculeUnique: true,
                  utilisateur: { select: { nom: true, prenom: true } },
                },
              },
            },
          },
        },
      },
    },
  },
} satisfies Prisma.CorrectionNotesSelect;

type CorrectionRow = Prisma.CorrectionNotesGetPayload<{ select: typeof CORRECTION_SELECT }>;

/** Données d'une demande nécessaires à la décision. */
const CORRECTION_A_DECIDER_SELECT = {
  id: true,
  lotId: true,
  demandeurId: true,
  motif: true,
  statut: true,
  version: true,
  reclamationId: true,
  reclamation: { select: { etudiant: { select: { userId: true } } } },
  lot: { select: LOT_CONTEXTE_SELECT },
  lignes: {
    select: {
      noteEtudiantId: true,
      ancienneValeur: true,
      nouvelleValeur: true,
      noteEtudiant: {
        select: { inscription: { select: { etudiant: { select: { id: true, userId: true } } } } },
      },
    },
  },
} satisfies Prisma.CorrectionNotesSelect;

type CorrectionADecider = Prisma.CorrectionNotesGetPayload<{ select: typeof CORRECTION_A_DECIDER_SELECT }>;

/**
 * Correction des notes après publication (chantier N-06).
 *
 * REGLES_IMPLEMENTATION § 6.1 : une note validée n'est modifiable que par un
 * workflow de correction formel. Ce service est le SEUL chemin qui modifie une
 * note d'un lot publié : il n'appelle pas `verifierSaisieOuverte` (N-02), dont
 * le comportement reste inchangé pour la saisie directe.
 *
 * - **Demande** : motif obligatoire, une ou plusieurs notes du lot publié et
 *   leur valeur rectifiée ; la valeur courante est relevée (`ancienneValeur`).
 *   Une note ne figure que dans une demande en attente à la fois.
 * - **Décision** (approbation ou refus motivé) par un compte habilité, autre
 *   que le demandeur et le titulaire du cours, sous verrou optimiste. À
 *   l'approbation, dans la même transaction : numéro de version rectificative
 *   du lot, notes modifiées seulement si elles valent encore `ancienneValeur`
 *   (sinon 409, demande obsolète), `NoteEtudiantHistory`, preuve de
 *   communication remise à jour, audit et notifications.
 *
 * Aucun réessai automatique : opération strictement une fois.
 */
@Injectable()
export class CorrectionNotesService {
  private readonly logger = new Logger(CorrectionNotesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly habilitations: HabilitationsCorrectionNotesService,
    private readonly decideurs: DecideursCircuitNotesService,
    private readonly lots: LotNotesService,
  ) {}

  // ── Demande ───────────────────────────────────────────────────────────────

  async demander(dto: DemanderCorrectionNotesDto, user: Appelant): Promise<CorrectionNotesResponseDto> {
    const lot = await this.prisma.lotNotes.findUnique({
      where: { id: dto.lotId },
      select: LOT_CONTEXTE_SELECT,
    });
    if (!lot) throw new NotFoundException(`Lot de notes introuvable (id: ${dto.lotId})`);
    if (lot.etapeCourante !== EtapeCircuitNotes.PUBLIE) {
      throw new ConflictException(
        "Seules les notes d'un lot publié passent par une correction formelle. Avant la publication, " +
          'le lot est rejeté ou renvoyé dans le circuit de validation.',
      );
    }

    const habilitation = await this.habilitations.habilitationDemande(user, lot);
    if (!habilitation.habilite) throw new ForbiddenException(habilitation.raison);

    const ids = dto.lignes.map((ligne) => ligne.noteEtudiantId);
    if (new Set(ids).size !== ids.length) {
      throw new BadRequestException('Une même note figure plusieurs fois dans la demande.');
    }
    const motif = dto.motif?.trim();
    if (!motif) throw new BadRequestException('Le motif de la demande de correction est obligatoire.');

    const id = await this.prisma.$transaction(async (tx) => {
      // Valeurs relevées dans la transaction : ce sont elles que l'approbation
      // exigera de retrouver inchangées.
      const notes = await tx.noteEtudiant.findMany({
        where: { AND: [{ id: { in: ids } }, filtreNotesDuLot(lot)] },
        select: { id: true, noteBrute: true },
      });
      if (notes.length !== ids.length) {
        throw new BadRequestException(
          `${ids.length - notes.length} note(s) introuvable(s) ou ne relevant pas de ce lot.`,
        );
      }
      const valeurs = new Map(notes.map((note) => [note.id, note.noteBrute]));
      for (const ligne of dto.lignes) {
        if (Number(valeurs.get(ligne.noteEtudiantId)) === ligne.nouvelleValeur) {
          throw new BadRequestException(
            `La valeur proposée pour la note ${ligne.noteEtudiantId} est identique à sa valeur actuelle.`,
          );
        }
      }

      if (dto.reclamationId) await this.verifierReclamation(tx, dto.reclamationId, lot.id);

      const enAttente = await tx.ligneCorrectionNotes.count({
        where: { noteEtudiantId: { in: ids }, correction: { statut: StatutCorrectionNotes.EN_ATTENTE } },
      });
      if (enAttente > 0) {
        throw new ConflictException(
          'Une demande de correction en attente vise déjà au moins une de ces notes : elle doit être décidée avant.',
        );
      }

      const creee = await tx.correctionNotes.create({
        data: {
          lotId: lot.id,
          demandeurId: user.id,
          motif,
          reclamationId: dto.reclamationId ?? null,
          lignes: {
            create: dto.lignes.map((ligne) => ({
              noteEtudiantId: ligne.noteEtudiantId,
              ancienneValeur: valeurs.get(ligne.noteEtudiantId) as Prisma.Decimal,
              nouvelleValeur: ligne.nouvelleValeur,
            })),
          },
        },
        select: { id: true },
      });

      // Ni valeur de note ni motif dans le journal : ils restent dans la demande.
      await this.audit.record(tx, {
        action: 'CREATE',
        entity: 'CorrectionNotes',
        entityId: creee.id,
        actorId: user.id,
        details: {
          lotId: lot.id,
          nombreNotes: dto.lignes.length,
          role: habilitation.role,
          ...(dto.reclamationId ? { reclamationId: dto.reclamationId } : {}),
        },
      });

      const destinataires = await this.habilitations.destinatairesDecision(tx, lot, user.id);
      if (destinataires.length === 0) {
        this.logger.warn(`Correction ${creee.id} : aucun compte habilité à la décider n'est désigné.`);
      } else {
        await this.notifications.notifier(
          tx,
          {
            destinataireIds: destinataires,
            categorie: CategorieNotification.VALIDATION_NOTES,
            titre: 'Correction de notes à décider',
            message:
              `Une correction de ${dto.lignes.length} note(s) du lot ${objetLot(lot)} ` +
              'attend votre décision. Le motif figure dans la demande.',
            lien: `/pedagogie/corrections-notes/${creee.id}`,
            entity: 'CorrectionNotes',
            entityId: creee.id,
          },
          user.id,
        );
      }
      return creee.id;
    });

    this.logger.log(`Correction de notes ${id} demandée sur le lot ${lot.id} par ${user.id}`);
    return this.lireDetail(id);
  }

  // ── Décision ──────────────────────────────────────────────────────────────

  async decider(
    id: string,
    dto: DeciderCorrectionNotesDto,
    user: Appelant,
  ): Promise<CorrectionNotesResponseDto> {
    const correction = await this.prisma.correctionNotes.findUnique({
      where: { id },
      select: CORRECTION_A_DECIDER_SELECT,
    });
    if (!correction) throw this.introuvable(id);
    if (correction.statut !== StatutCorrectionNotes.EN_ATTENTE) {
      throw new ConflictException('Cette demande de correction a déjà été décidée.');
    }

    const lot = correction.lot;
    const habilitation = await this.habilitations.habilitationDecision(user, lot, correction.demandeurId);
    if (!habilitation.habilite) throw new ForbiddenException(habilitation.raison);

    if (correction.version !== dto.version) throw this.conflitVersion();

    const approuver = dto.decision === StatutCorrectionNotes.APPROUVEE;
    const motifDecision = dto.motif?.trim() || null;
    if (!approuver && !motifDecision) {
      // Déjà contrôlé par le DTO ; garde-fou pour un appel interne.
      throw new BadRequestException('Un motif est obligatoire pour un refus.');
    }

    const numero = await this.prisma.$transaction(
      async (tx) => {
        const maintenant = new Date();

        // 1. Numéro de version rectificative : l'UPDATE verrouille la ligne
        //    du lot, ce qui sérialise deux approbations sur le même lot.
        let numeroRectificatif: number | null = null;
        if (approuver) {
          const lotMaj = await tx.lotNotes.update({
            where: { id: lot.id },
            data: { versionRectificative: { increment: 1 } },
            select: { versionRectificative: true },
          });
          numeroRectificatif = lotMaj.versionRectificative;
        }

        // 2. Verrou optimiste de la demande.
        const { count } = await tx.correctionNotes.updateMany({
          where: { id, version: dto.version, statut: StatutCorrectionNotes.EN_ATTENTE },
          data: {
            statut: dto.decision,
            version: { increment: 1 },
            decideurId: user.id,
            decideLe: maintenant,
            motifDecision,
            numeroRectificatif,
          },
        });
        if (count === 0) throw this.conflitVersion();

        // 3. Version rectificative, puis solde de la réclamation citée (N-05).
        if (approuver) {
          await this.appliquer(tx, correction, numeroRectificatif as number, maintenant, user.id);
          if (correction.reclamationId) {
            await this.solderReclamation(tx, correction, numeroRectificatif as number, user.id);
          }
        }

        // 4. Audit de la décision (le motif reste dans la demande).
        await this.audit.record(tx, {
          action: 'UPDATE',
          entity: 'CorrectionNotes',
          entityId: id,
          actorId: user.id,
          details: {
            decision: dto.decision,
            role: habilitation.role,
            version: dto.version + 1,
            ...(approuver ? { numeroRectificatif, nombreNotes: correction.lignes.length } : {}),
          },
        });

        // 5. Notifications.
        await this.notifierDecision(tx, correction, approuver, numeroRectificatif, user.id);
        return numeroRectificatif;
      },
      { timeout: DELAI_TRANSACTION_DECISION_MS },
    );

    this.logger.log(
      `Correction de notes ${id} : ${dto.decision}` +
        (numero !== null ? ` (version rectificative ${numero} du lot ${lot.id})` : '') +
        ` par ${user.id}`,
    );
    return this.lireDetail(id);
  }

  // ── Lectures ──────────────────────────────────────────────────────────────

  /**
   * Demandes en attente que l'appelant peut décider, les plus anciennes
   * d'abord : ni les siennes, ni celles des lots de ses propres cours.
   */
  async findADecider(query: PaginationDto, user: Appelant): Promise<PaginatedCorrectionsNotesResponseDto> {
    if (!this.habilitations.rolesDecision().some((role) => user.roles.includes(role))) {
      return { data: [], meta: buildMeta(0, query) };
    }
    const where: Prisma.CorrectionNotesWhereInput = {
      statut: StatutCorrectionNotes.EN_ATTENTE,
      demandeurId: { not: user.id },
      lot: { coursClasse: { cours: { enseignant: { personnel: { userId: { not: user.id } } } } } },
    };
    const [rows, total] = await Promise.all([
      this.prisma.correctionNotes.findMany({
        where,
        select: CORRECTION_SELECT,
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.correctionNotes.count({ where }),
    ]);

    await this.audit.recordConsultation(this.prisma, {
      entity: 'CorrectionNotes',
      entityId: CONSULTATION_SANS_PERIMETRE,
      actorId: user.id,
      details: { objet: 'a-decider', page: query.page, limit: query.limit, lignes: rows.length },
    });
    return { data: rows.map(toDto), meta: buildMeta(total, query) };
  }

  /** Historique des corrections d'un lot, dans le périmètre du dépôt (N-04). */
  async findByLot(
    query: ListCorrectionsLotQueryDto,
    user: Appelant,
  ): Promise<PaginatedCorrectionsNotesResponseDto> {
    await this.lots.findResumeDansPerimetre(query.lotId, user, ROLES_DEPOT_SANS_RESTRICTION);

    const where: Prisma.CorrectionNotesWhereInput = { lotId: query.lotId };
    const [rows, total] = await Promise.all([
      this.prisma.correctionNotes.findMany({
        where,
        select: CORRECTION_SELECT,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.correctionNotes.count({ where }),
    ]);

    await this.audit.recordConsultation(this.prisma, {
      entity: 'LotNotes',
      entityId: query.lotId,
      actorId: user.id,
      details: { objet: 'corrections', page: query.page, limit: query.limit, lignes: rows.length },
    });
    return { data: rows.map(toDto), meta: buildMeta(total, query) };
  }

  /**
   * Détail d'une demande : pour son demandeur, un compte détenant un rôle de
   * décision, ou un lecteur du dépôt du lot (même périmètre que N-04). Sinon
   * 404, sans révéler l'existence de la demande.
   */
  async findOne(id: string, user: Appelant): Promise<CorrectionNotesResponseDto> {
    const row = await this.prisma.correctionNotes.findUnique({ where: { id }, select: CORRECTION_SELECT });
    if (!row) throw this.introuvable(id);

    const decideur = this.habilitations.rolesDecision().some((role) => user.roles.includes(role));
    if (row.demandeurId !== user.id && !decideur) {
      try {
        await this.lots.findResumeDansPerimetre(row.lotId, user, ROLES_DEPOT_SANS_RESTRICTION);
      } catch (error) {
        if (error instanceof NotFoundException) throw this.introuvable(id);
        throw error;
      }
    }

    await this.audit.recordConsultation(this.prisma, {
      entity: 'CorrectionNotes',
      entityId: id,
      actorId: user.id,
      details: { lotId: row.lotId },
    });
    return toDto(row);
  }

  // ── Helpers ───────────────────────────────────────────────────────────────

  /**
   * Applique la version rectificative : notes, historique, preuve de
   * communication, audit du lot. Une note qui ne vaut plus `ancienneValeur`
   * rend la demande obsolète (409, tout est annulé).
   */
  private async appliquer(
    tx: Prisma.TransactionClient,
    correction: CorrectionADecider,
    numero: number,
    maintenant: Date,
    acteurId: string,
  ): Promise<void> {
    for (const ligne of correction.lignes) {
      // Comparaison et écriture en une requête : aucune autre écriture ne
      // peut s'intercaler entre la lecture de la valeur et sa modification.
      const { count } = await tx.noteEtudiant.updateMany({
        where: { id: ligne.noteEtudiantId, noteBrute: ligne.ancienneValeur },
        data: { noteBrute: ligne.nouvelleValeur },
      });
      if (count === 0) {
        throw new ConflictException(
          `La note ${ligne.noteEtudiantId} a changé depuis la demande : celle-ci est obsolète et doit ` +
            'être refusée puis présentée à nouveau.',
        );
      }
    }

    // Historique des valeurs (seule trace des valeurs, comme pour la saisie :
    // pas d'audit générique de la note). Auteur : le demandeur, auteur des
    // valeurs rectifiées ; l'approbateur figure dans la demande.
    await tx.noteEtudiantHistory.createMany({
      data: correction.lignes.map((ligne) => ({
        noteEtudiantId: ligne.noteEtudiantId,
        ancienneValeur: ligne.ancienneValeur,
        nouvelleValeur: ligne.nouvelleValeur,
        modifieParId: correction.demandeurId,
        motif: `Version rectificative n° ${numero} (correction ${correction.id}) : ${correction.motif}`,
      })),
    });

    // Preuve de communication : nouvelle mise à disposition, consultation à
    // re-dater par la prochaine lecture de l'étudiant (N-04). Les dates
    // précédentes sont conservées dans le journal d'audit.
    const etudiantIds = [...new Set(correction.lignes.map((l) => l.noteEtudiant.inscription.etudiant.id))];
    const communications = await tx.communicationNotesEtudiant.findMany({
      where: { lotId: correction.lotId, etudiantId: { in: etudiantIds } },
      select: { id: true, misADispositionLe: true, consulteLe: true },
    });
    if (communications.length > 0) {
      await tx.communicationNotesEtudiant.updateMany({
        where: { id: { in: communications.map((c) => c.id) } },
        data: { misADispositionLe: maintenant, consulteLe: null },
      });
      await this.audit.recordMany(
        tx,
        communications.map((c) => ({
          action: 'UPDATE' as const,
          entity: 'CommunicationNotesEtudiant' as const,
          entityId: c.id,
          actorId: acteurId,
          details: {
            motif: 'version rectificative',
            correctionId: correction.id,
            numeroRectificatif: numero,
            ancienneMiseADisposition: c.misADispositionLe.toISOString(),
            ancienneConsultation: c.consulteLe?.toISOString() ?? null,
          },
        })),
      );
    }

    await this.audit.record(tx, {
      action: 'UPDATE',
      entity: 'LotNotes',
      entityId: correction.lotId,
      actorId: acteurId,
      details: {
        correctionId: correction.id,
        versionRectificative: numero,
        nombreNotes: correction.lignes.length,
      },
    });
  }

  /**
   * Notifie le demandeur de la décision ; à l'approbation, aussi les
   * étudiants concernés et les destinataires du dépôt (N-04), sans motif ni
   * valeur de note dans les messages.
   */
  private async notifierDecision(
    tx: Prisma.TransactionClient,
    correction: CorrectionADecider,
    approuver: boolean,
    numero: number | null,
    acteurId: string,
  ): Promise<void> {
    const lot = correction.lot;
    const objet = objetLot(lot);
    await this.notifications.notifier(
      tx,
      {
        destinataireIds: [correction.demandeurId],
        categorie: CategorieNotification.VALIDATION_NOTES,
        titre: approuver ? 'Correction de notes approuvée' : 'Correction de notes refusée',
        message: approuver
          ? `Votre demande de correction du lot ${objet} est approuvée (version rectificative n° ${numero}).`
          : `Votre demande de correction du lot ${objet} est refusée. Le motif figure dans la demande.`,
        lien: `/pedagogie/corrections-notes/${correction.id}`,
        entity: 'CorrectionNotes',
        entityId: correction.id,
      },
      acteurId,
    );
    if (!approuver) return;

    // L'auteur de la réclamation soldée est prévenu même si aucune de ses
    // notes n'est rectifiée (réclamation sur le lot entier).
    const etudiants = [
      ...new Set([
        ...correction.lignes.map((l) => l.noteEtudiant.inscription.etudiant.userId),
        ...(correction.reclamation ? [correction.reclamation.etudiant.userId] : []),
      ]),
    ];
    await this.notifications.notifier(
      tx,
      {
        destinataireIds: etudiants,
        categorie: CategorieNotification.VALIDATION_NOTES,
        titre: 'Notes rectifiées',
        message: `Vos notes du cours ${objet} ont été rectifiées. La version à jour figure dans vos résultats.`,
        lien: '/etudiant/resultats',
        entity: 'LotNotes',
        entityId: lot.id,
      },
      acteurId,
    );

    const depot = await this.decideurs.destinatairesDepot(tx, lot);
    if (depot.length === 0) {
      this.logger.warn(`Lot de notes ${lot.id} rectifié : aucun destinataire du dépôt n'est désigné.`);
      return;
    }
    await this.notifications.notifier(
      tx,
      {
        destinataireIds: depot,
        categorie: CategorieNotification.VALIDATION_NOTES,
        titre: 'Dépôt de notes rectifié',
        message:
          `Le dépôt du lot de notes ${objet} a été rectifié (version rectificative n° ${numero}, ` +
          `${etudiants.length} étudiant(s) concerné(s)).`,
        lien: `/pedagogie/lots-notes/${lot.id}/depot`,
        entity: 'LotNotes',
        entityId: lot.id,
      },
      acteurId,
    );
  }

  /**
   * Réclamation citée par une demande : verrouillée (`FOR UPDATE`, ce qui
   * sérialise deux demandes qui la citent), du même lot, déclarée fondée, et
   * citée par aucune autre demande en attente.
   */
  private async verifierReclamation(
    tx: Prisma.TransactionClient,
    reclamationId: string,
    lotId: string,
  ): Promise<void> {
    const lignes = await tx.$queryRaw<Array<{ lotId: string; statut: StatutReclamationNotes }>>`
      SELECT "lotId", "statut" FROM "ReclamationNotes" WHERE "id" = ${reclamationId} FOR UPDATE`;
    const reclamation = lignes[0];
    if (!reclamation || reclamation.lotId !== lotId) {
      throw new BadRequestException('Réclamation introuvable ou ne relevant pas de ce lot.');
    }
    if (reclamation.statut !== StatutReclamationNotes.FONDEE) {
      throw new ConflictException(
        'Seule une réclamation déclarée fondée, et pas encore soldée, peut être citée par une correction.',
      );
    }
    const enAttente = await tx.correctionNotes.count({
      where: { reclamationId, statut: StatutCorrectionNotes.EN_ATTENTE },
    });
    if (enAttente > 0) {
      throw new ConflictException('Une demande de correction en attente cite déjà cette réclamation.');
    }
  }

  /**
   * Solde la réclamation citée par une correction approuvée : FONDEE →
   * CORRIGEE, historique et audit (sans motif). La décision de la section
   * reste renseignée. Une réclamation qui n'est plus fondée annule tout.
   */
  private async solderReclamation(
    tx: Prisma.TransactionClient,
    correction: CorrectionADecider,
    numero: number,
    acteurId: string,
  ): Promise<void> {
    const reclamationId = correction.reclamationId as string;
    const { count } = await tx.reclamationNotes.updateMany({
      where: { id: reclamationId, statut: StatutReclamationNotes.FONDEE },
      data: { statut: StatutReclamationNotes.CORRIGEE, version: { increment: 1 } },
    });
    if (count === 0) {
      throw new ConflictException(
        "La réclamation citée par la demande n'est plus fondée : la demande doit être refusée puis présentée à nouveau.",
      );
    }
    await tx.evenementReclamationNotes.create({
      data: {
        reclamationId,
        statut: StatutReclamationNotes.CORRIGEE,
        acteurId,
        commentaire: `Correction ${correction.id}, version rectificative n° ${numero}`,
      },
    });
    await this.audit.record(tx, {
      action: 'UPDATE',
      entity: 'ReclamationNotes',
      entityId: reclamationId,
      actorId: acteurId,
      details: {
        statut: StatutReclamationNotes.CORRIGEE,
        correctionId: correction.id,
        numeroRectificatif: numero,
      },
    });
  }

  private async lireDetail(id: string): Promise<CorrectionNotesResponseDto> {
    const row = await this.prisma.correctionNotes.findUnique({ where: { id }, select: CORRECTION_SELECT });
    if (!row) throw this.introuvable(id);
    return toDto(row);
  }

  private conflitVersion(): ConflictException {
    return new ConflictException(
      'La demande a été modifiée entre-temps (version ou statut différent) : rechargez-la avant de décider.',
    );
  }

  private introuvable(id: string): NotFoundException {
    return new NotFoundException(`Demande de correction introuvable (id: ${id})`);
  }
}

/** Désignation du lot (cours, classe, année), sans donnée d'étudiant. */
function objetLot(lot: LotContexte): string {
  const cours = lot.coursClasse.cours;
  const titre = cours.titre.length > 150 ? `${cours.titre.slice(0, 149)}…` : cours.titre;
  return `${cours.codeCours} — ${titre} (${lot.coursClasse.classe.libelle}, ${lot.anneeUniversitaire.libelle})`;
}

function toDto(row: CorrectionRow): CorrectionNotesResponseDto {
  return {
    id: row.id,
    lotId: row.lotId,
    coursCode: row.lot.coursClasse.cours.codeCours,
    coursTitre: row.lot.coursClasse.cours.titre,
    classeLibelle: row.lot.coursClasse.classe.libelle,
    anneeLibelle: row.lot.anneeUniversitaire.libelle,
    session: row.lot.session,
    demandeurId: row.demandeurId,
    demandeurNom: row.demandeur.nom,
    demandeurPrenom: row.demandeur.prenom,
    motif: row.motif,
    reclamationId: row.reclamationId,
    statut: row.statut,
    version: row.version,
    decideurId: row.decideurId,
    decideurNom: row.decideur?.nom ?? null,
    decideurPrenom: row.decideur?.prenom ?? null,
    motifDecision: row.motifDecision,
    decideLe: row.decideLe,
    numeroRectificatif: row.numeroRectificatif,
    createdAt: row.createdAt,
    lignes: row.lignes.map((ligne) => ({
      noteEtudiantId: ligne.noteEtudiantId,
      etudiantId: ligne.noteEtudiant.inscription.etudiant.id,
      matricule: ligne.noteEtudiant.inscription.etudiant.matriculeUnique,
      nom: ligne.noteEtudiant.inscription.etudiant.utilisateur.nom,
      prenom: ligne.noteEtudiant.inscription.etudiant.utilisateur.prenom,
      epreuveType: ligne.noteEtudiant.epreuve.type,
      ancienneValeur: Number(ligne.ancienneValeur),
      nouvelleValeur: Number(ligne.nouvelleValeur),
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
