import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { CategorieNotification, DecisionCircuitNotes, EtapeCircuitNotes, SessionNotes } from '@prisma/client';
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
import { filtreNotesDuLot } from './verrou-notes';

type Appelant = Pick<AuthenticatedUser, 'id' | 'roles'>;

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
    // Jamais PUBLIE ici : l'approbation au Grand Conseil n'est pas recevable (N-04).
    const etapeResultante = resultat.etapeResultante as EtapeDecisionnelle;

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
      const { count } = await tx.lotNotes.updateMany({
        where: { id, version: dto.version, etapeCourante: etape },
        data: { etapeCourante: etapeResultante, version: { increment: 1 } },
      });
      if (count === 0) throw this.conflitVersion();

      // 2. Après l'UPDATE : aucune note ne peut plus être ajoutée au lot.
      if (dto.decision === DecisionCircuitNotes.APPROUVE && etape === EtapeCircuitNotes.SAISIE_ENSEIGNANT) {
        const nombreNotes = await tx.noteEtudiant.count({ where: filtreNotesDuLot(lot) });
        if (nombreNotes === 0) {
          throw new ConflictException('Le lot ne contient aucune note : il ne peut pas être soumis.');
        }
      }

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

      // 4. Audit : le motif reste dans DecisionLotNotes, pas dans le journal.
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
        },
      });

      // 5. Notification du niveau suivant (ou de celui où le lot revient).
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
    });

    this.logger.log(
      `Lot de notes ${id} : ${dto.decision} à ${etape} → ${etapeResultante} ` +
        `(décision ${decisionId}) par ${user.id}`,
    );
    return this.lots.lireDetail(id);
  }

  private conflitVersion(): ConflictException {
    return new ConflictException(
      'Le lot a été modifié entre-temps (version ou étape différente) : rechargez-le avant de décider.',
    );
  }
}

/** Titre et message d'une notification d'étape, sans donnée d'étudiant ni motif. */
function messageNotification(
  lot: LotContexte,
  decision: DecisionCircuitNotes,
  etape: EtapeDecisionnelle,
  etapeResultante: EtapeDecisionnelle,
): { titre: string; message: string } {
  const cours = lot.coursClasse.cours;
  const session = lot.session === SessionNotes.RATTRAPAGE ? 'session de rattrapage' : 'session normale';
  // Intitulé du cours tronqué : le message reste sous la limite des notifications.
  const titreCours = cours.titre.length > 150 ? `${cours.titre.slice(0, 149)}…` : cours.titre;
  const objet =
    `Le lot de notes ${cours.codeCours} — ${titreCours} (${lot.coursClasse.classe.libelle}, ` +
    `${lot.anneeUniversitaire.libelle}, ${session})`;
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
