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
  DecisionCircuitNotes,
  EtapeCircuitNotes,
  Prisma,
  SessionNotes,
} from '@prisma/client';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { AuditService } from '../../common/audit/audit.service';
import { PrismaService } from '../../database/prisma/prisma.service';
import { NotificationsService } from '../../notifications/notifications.service';
import { LIBELLES_ETAPES_CIRCUIT_NOTES, etapeApresDecision, motifObligatoire } from './circuit-notes';
import type { EtapeDecisionnelle } from './circuit-notes.config';
import {
  DecideursCircuitNotesService,
  LOT_CONTEXTE_SELECT,
  type LotContexte,
} from './decideurs-circuit-notes.service';
import { DeciderLotNotesDto } from './dto/decider-lot-notes.dto';
import type { LotNotesDetailResponseDto } from './dto/lot-notes.response.dto';
import { LotNotesService } from './lot-notes.service';
import { PresentationNotesService, type ResumePresentation } from './presentation-notes.service';
import { filtreNotesDuLot } from './verrou-notes';

type Appelant = Pick<AuthenticatedUser, 'id' | 'roles'>;

/**
 * Délai de la transaction d'une décision. Le délai par défaut de Prisma (5 s)
 * est court pour une publication, qui écrit une communication, une
 * notification et une entrée d'audit par étudiant du lot (en requêtes
 * groupées) ; il reste borné pour ne pas tenir les verrous indéfiniment.
 */
const DELAI_TRANSACTION_DECISION_MS = 20_000;

/**
 * Transitions du circuit de validation des notes (chantier N-03) : approuver,
 * rejeter ou renvoyer un lot à l'étape où il se trouve.
 *
 * Une décision, en une seule transaction :
 * 1. passage du lot à l'étape résultante sous verrou optimiste (`version`
 *    attendue + étape lue) : deux décisions concurrentes ne peuvent pas
 *    réussir toutes les deux ;
 * 2. à la soumission (approbation à la saisie enseignant), refus d'un lot sans
 *    aucune note ;
 * 3. ligne `DecisionLotNotes` (approbateur, date, motif) ;
 * 4. audit `UPDATE` du lot ;
 * 5. notification des comptes habilités à l'étape résultante.
 *
 * Publication (N-04) : l'approbation au Grand Conseil fait passer le lot à
 * `PUBLIE`, date `publieLe`, met les notes à disposition de chaque étudiant du
 * lot (`CommunicationNotesEtudiant`, preuve de communication), notifie ces
 * étudiants et adresse le dépôt unique au département, à la Scolarité et à la
 * DGA Études — dans la même transaction.
 *
 * Présentation aux étudiants (N-02b) : la soumission ouvre la présentation
 * (étudiants notifiés) ; la transmission à la section la clôt sous conditions
 * (`PresentationNotesService`) ; un rejet ou un renvoi en saisie depuis la
 * présentation l'interrompt.
 *
 * Aucun réessai automatique (validation de notes : opération strictement une
 * fois). Les règles d'étape sont dans `circuit-notes.ts`, les habilitations
 * dans `DecideursCircuitNotesService`.
 */
@Injectable()
export class TransitionsLotNotesService {
  private readonly logger = new Logger(TransitionsLotNotesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly decideurs: DecideursCircuitNotesService,
    private readonly lots: LotNotesService,
    private readonly presentations: PresentationNotesService,
  ) {}

  async decider(
    id: string,
    dto: DeciderLotNotesDto,
    user: Appelant,
  ): Promise<LotNotesDetailResponseDto> {
    const lot = await this.prisma.lotNotes.findUnique({ where: { id }, select: LOT_CONTEXTE_SELECT });
    if (!lot) throw new NotFoundException(`Lot de notes introuvable (id: ${id})`);

    const resultat = etapeApresDecision(lot.etapeCourante, dto.decision);
    if (!resultat.recevable) throw new ConflictException(resultat.raison);
    // Recevable : l'étape n'est pas finale, donc décisionnelle.
    const etape = lot.etapeCourante as EtapeDecisionnelle;
    const etapeResultante = resultat.etapeResultante;
    const publication = etapeResultante === EtapeCircuitNotes.PUBLIE;

    const habilitation = await this.decideurs.habilitation(user, lot, etape);
    if (!habilitation.habilite) throw new ForbiddenException(habilitation.raison);

    if (lot.version !== dto.version) throw this.conflitVersion();

    const motif = dto.motif?.trim() || null;
    if (motifObligatoire(dto.decision) && !motif) {
      // Déjà contrôlé par le DTO ; garde-fou pour un appel interne.
      throw new BadRequestException('Un motif est obligatoire pour un rejet ou un renvoi.');
    }

    const decisionId = await this.prisma.$transaction(async (tx) => {
      // 1. Verrou optimiste : version ET étape lues plus haut. L'UPDATE prend
      //    le verrou exclusif de la ligne : une saisie de note en cours (lot
      //    lu FOR SHARE, N-02) se termine avant, une saisie ultérieure verra
      //    la nouvelle étape.
      const maintenant = new Date();
      const { count } = await tx.lotNotes.updateMany({
        where: { id, version: dto.version, etapeCourante: etape },
        data: {
          etapeCourante: etapeResultante,
          version: { increment: 1 },
          ...(publication ? { publieLe: maintenant } : {}),
        },
      });
      if (count === 0) throw this.conflitVersion();

      // 2. Après l'UPDATE : aucune note ne peut plus être ajoutée au lot.
      if (dto.decision === DecisionCircuitNotes.APPROUVE && etape === EtapeCircuitNotes.SAISIE_ENSEIGNANT) {
        const nombreNotes = await tx.noteEtudiant.count({ where: filtreNotesDuLot(lot) });
        if (nombreNotes === 0) {
          throw new ConflictException('Le lot ne contient aucune note : il ne peut pas être soumis.');
        }
      }

      // 2 bis. Présentation aux étudiants (N-02b) : ouverture à la soumission,
      //        clôture (ou refus, 409) à la transmission, interruption au
      //        retour en saisie.
      const presentation = await this.presentationDansDecision(
        tx,
        lot,
        dto.decision,
        etape,
        maintenant,
        user.id,
      );

      // 3. Historique (motif obligatoire aussi garanti par une contrainte CHECK).
      const decision = await tx.decisionLotNotes.create({
        data: {
          lotId: id,
          etape,
          decision: dto.decision,
          etapeResultante,
          approbateurId: user.id,
          motif,
        },
        select: { id: true },
      });

      // 4. Publication : mise à disposition de chaque étudiant du lot.
      const etudiants = publication ? await this.mettreADisposition(tx, lot, maintenant) : [];

      // 5. Audit : le motif reste dans DecisionLotNotes, pas dans le journal.
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'LotNotes',
        entityId: id,
        actorId: user.id,
        details: {
          decisionId: decision.id,
          decision: dto.decision,
          etape,
          etapeResultante,
          role: habilitation.role,
          version: dto.version + 1,
          ...(publication ? { publication: { nombreEtudiants: etudiants.length } } : {}),
          ...(presentation ? { presentation } : {}),
        },
      });

      // Soumission : les étudiants, notifiés à l'ouverture de la présentation,
      // sont les seuls destinataires (le titulaire vient de décider).
      if (dto.decision === DecisionCircuitNotes.APPROUVE && etape === EtapeCircuitNotes.SAISIE_ENSEIGNANT) {
        return decision.id;
      }

      // 6. Notifications : étudiants et dépôt à la publication ; sinon, comptes
      //    du niveau suivant (ou de celui où le lot revient).
      if (publication) {
        await this.notifierPublication(tx, lot, etudiants, user.id);
        return decision.id;
      }
      const destinataires = await this.decideurs.destinataires(tx, lot, etapeResultante);
      if (destinataires.length === 0) {
        this.logger.warn(
          `Lot de notes ${id} à l'étape ${etapeResultante} : aucun compte habilité désigné, ` +
            'le circuit est bloqué tant que personne n’y est rattaché.',
        );
      } else {
        await this.notifications.notifier(
          tx,
          {
            destinataireIds: destinataires,
            categorie: CategorieNotification.VALIDATION_NOTES,
            ...messageNotification(lot, dto.decision, etape, etapeResultante),
            lien: `/pedagogie/lots-notes/${id}`,
            entity: 'LotNotes',
            entityId: id,
          },
          user.id,
        );
      }

      return decision.id;
    }, { timeout: DELAI_TRANSACTION_DECISION_MS });

    this.logger.log(
      `Lot de notes ${id} : ${dto.decision} à ${etape} → ${etapeResultante} ` +
        `(décision ${decisionId}) par ${user.id}`,
    );
    return this.lots.lireDetail(id);
  }

  /** Effet d'une décision sur la présentation aux étudiants (N-02b). */
  private presentationDansDecision(
    tx: Prisma.TransactionClient,
    lot: LotContexte,
    decision: DecisionCircuitNotes,
    etape: EtapeCircuitNotes,
    maintenant: Date,
    acteurId: string,
  ): Promise<ResumePresentation | null> {
    if (decision === DecisionCircuitNotes.APPROUVE) {
      if (etape === EtapeCircuitNotes.SAISIE_ENSEIGNANT) {
        return this.presentations.ouvrir(tx, lot, maintenant, acteurId);
      }
      if (etape === EtapeCircuitNotes.PRESENTATION_ETUDIANTS) {
        return this.presentations.cloturerPourTransmission(tx, lot, maintenant);
      }
      return Promise.resolve(null);
    }
    // Rejet ou renvoi depuis la présentation : retour en saisie.
    return etape === EtapeCircuitNotes.PRESENTATION_ETUDIANTS
      ? this.presentations.interrompre(tx, lot, maintenant)
      : Promise.resolve(null);
  }

  /**
   * Crée la preuve de mise à disposition des notes pour chaque étudiant ayant
   * au moins une note dans le lot. Renvoie les étudiants concernés.
   */
  private async mettreADisposition(
    tx: Prisma.TransactionClient,
    lot: LotContexte,
    maintenant: Date,
  ): Promise<{ id: string; userId: string }[]> {
    const lignes = await tx.noteEtudiant.findMany({
      where: filtreNotesDuLot(lot),
      distinct: ['inscriptionId'],
      select: { inscription: { select: { etudiant: { select: { id: true, userId: true } } } } },
    });
    // Une inscription par étudiant et par année : dédoublonnage par prudence,
    // la contrainte unique (lot, étudiant) refuserait un doublon.
    const parId = new Map(lignes.map((l) => [l.inscription.etudiant.id, l.inscription.etudiant]));
    const etudiants = [...parId.values()];
    if (etudiants.length > 0) {
      await tx.communicationNotesEtudiant.createMany({
        data: etudiants.map((e) => ({ lotId: lot.id, etudiantId: e.id, misADispositionLe: maintenant })),
      });
    }
    return etudiants;
  }

  /** Notifie les étudiants du lot publié et les destinataires du dépôt. */
  private async notifierPublication(
    tx: Prisma.TransactionClient,
    lot: LotContexte,
    etudiants: { userId: string }[],
    acteurId: string,
  ): Promise<void> {
    const objet = objetLot(lot);
    if (etudiants.length > 0) {
      await this.notifications.notifier(
        tx,
        {
          destinataireIds: etudiants.map((e) => e.userId),
          categorie: CategorieNotification.VALIDATION_NOTES,
          titre: 'Notes publiées',
          message: `Vos notes du cours ${objet} sont publiées et consultables dans vos résultats.`,
          lien: '/etudiant/resultats',
          entity: 'LotNotes',
          entityId: lot.id,
        },
        acteurId,
      );
    }

    const depot = await this.decideurs.destinatairesDepot(tx, lot);
    if (depot.length === 0) {
      this.logger.warn(`Lot de notes ${lot.id} publié : aucun destinataire du dépôt n'est désigné.`);
      return;
    }
    await this.notifications.notifier(
      tx,
      {
        destinataireIds: depot,
        categorie: CategorieNotification.VALIDATION_NOTES,
        titre: 'Dépôt de notes publiées',
        message:
          `Le lot de notes ${objet} a été publié par le Grand Conseil ` +
          `(${etudiants.length} étudiant(s)). Le dépôt est consultable dans l'application.`,
        lien: `/pedagogie/lots-notes/${lot.id}/depot`,
        entity: 'LotNotes',
        entityId: lot.id,
      },
      acteurId,
    );
  }

  private conflitVersion(): ConflictException {
    return new ConflictException(
      'Le lot a été modifié entre-temps (version ou étape différente) : rechargez-le avant de décider.',
    );
  }
}

/** Désignation du lot : cours, classe, année, session (sans donnée d'étudiant). */
function objetLot(lot: LotContexte): string {
  const cours = lot.coursClasse.cours;
  const session = lot.session === SessionNotes.RATTRAPAGE ? 'session de rattrapage' : 'session normale';
  // Intitulé du cours tronqué : le message reste sous la limite des notifications.
  const titreCours = cours.titre.length > 150 ? `${cours.titre.slice(0, 149)}…` : cours.titre;
  return (
    `${cours.codeCours} — ${titreCours} (${lot.coursClasse.classe.libelle}, ` +
    `${lot.anneeUniversitaire.libelle}, ${session})`
  );
}

/** Titre et message d'une notification d'étape, sans donnée d'étudiant ni motif. */
function messageNotification(
  lot: LotContexte,
  decision: DecisionCircuitNotes,
  etape: EtapeDecisionnelle,
  etapeResultante: EtapeDecisionnelle,
): { titre: string; message: string } {
  const objet = `Le lot de notes ${objetLot(lot)}`;
  const vers = LIBELLES_ETAPES_CIRCUIT_NOTES[etapeResultante];

  if (decision === DecisionCircuitNotes.APPROUVE) {
    return {
      titre: 'Lot de notes à valider',
      message: `${objet} attend votre décision à l'étape « ${vers} ».`,
    };
  }
  const verbe = decision === DecisionCircuitNotes.REJETE ? 'rejeté' : 'renvoyé';
  return {
    titre: `Lot de notes ${verbe}`,
    message:
      `${objet} a été ${verbe} à l'étape « ${LIBELLES_ETAPES_CIRCUIT_NOTES[etape]} » et revient ` +
      `à l'étape « ${vers} ». Le motif figure dans l'historique du lot.`,
  };
}
