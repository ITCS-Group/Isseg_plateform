import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  OnModuleInit,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Prisma, StatutCongeAcademique, StatutInstanceCircuit } from '@prisma/client';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { CircuitsService, type IssueInstanceCircuit } from '../../circuits/circuits.service';
import { AuditService } from '../../common/audit/audit.service';
import { PrismaService } from '../../database/prisma/prisma.service';
import { NotificationsService } from '../../notifications/notifications.service';
import { StorageService } from '../../storage/storage.service';
import { CONFIG_CONGES, type ConfigConges } from './conges.config';
import {
  AjouterPieceCongeDto,
  AnnulerCongeDto,
  CongeDetailDto,
  CongeDto,
  CreerCongeDto,
  ListCongesQueryDto,
  ModifierCongeDto,
  PaginatedCongesResponseDto,
  PieceCongeDto,
  VersionCongeDto,
} from './dto/conges.dto';

type Appelant = Pick<AuthenticatedUser, 'id' | 'roles'>;

/** Circuit d'instruction (C-04), défini dans `circuits.definitions.ts`. */
export const CIRCUIT_CONGE = 'CONGE_ACADEMIQUE';

const JOUR_MS = 24 * 60 * 60 * 1000;
/** Même délais que les autres transactions à verrou (B-06, C-01). */
const OPTIONS_TX = { timeout: 10_000, maxWait: 5_000 };
const MESSAGE_INTROUVABLE = 'Demande de congé introuvable';
const STATUTS_EN_COURS: readonly StatutCongeAcademique[] = [
  StatutCongeAcademique.BROUILLON,
  StatutCongeAcademique.EN_INSTRUCTION,
];

const SELECT_CONGE = {
  id: true,
  etudiantId: true,
  anneeId: true,
  motif: true,
  justification: true,
  dateDebut: true,
  dateFin: true,
  statut: true,
  instanceCircuitId: true,
  saisieParId: true,
  soumisLe: true,
  decideLe: true,
  decideParId: true,
  commentaireDecision: true,
  annuleLe: true,
  motifAnnulation: true,
  version: true,
  createdAt: true,
  etudiant: {
    select: {
      id: true,
      matriculeUnique: true,
      userId: true,
      utilisateur: { select: { nom: true, prenom: true } },
    },
  },
} satisfies Prisma.CongeAcademiqueSelect;

type LigneConge = Prisma.CongeAcademiqueGetPayload<{ select: typeof SELECT_CONGE }>;

const SELECT_PIECE = {
  ajouteParId: true,
  createdAt: true,
  fichier: { select: { id: true, nomOriginal: true, typeMime: true, taille: true, sha256: true } },
} satisfies Prisma.PieceCongeSelect;

type LignePiece = Prisma.PieceCongeGetPayload<{ select: typeof SELECT_PIECE }>;

/** Date AAAA-MM-JJ → minuit UTC (heure de Conakry = UTC). */
function versDate(valeur: string): Date {
  return new Date(`${valeur}T00:00:00.000Z`);
}

function texteDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function dureeJours(debut: Date, fin: Date): number {
  return Math.round((fin.getTime() - debut.getTime()) / JOUR_MS) + 1;
}

/**
 * Congés académiques (chantier S-06).
 *
 * - La Scolarité constitue la demande pour l'étudiant (brouillon) : motif
 *   parmi ceux de la configuration, exposé, période d'un an au plus, pièces
 *   déposées par le stockage (B-04).
 * - La soumission lance le circuit `CONGE_ACADEMIQUE` (C-04) : avis de la
 *   Scolarité puis décision du directeur général, rôles et délais réglables
 *   par `CIRCUIT_CONGE_ACADEMIQUE_*`. Le moteur notifie les responsables,
 *   trace les décisions et relance les étapes en retard ; il interdit à
 *   l'agent qui a soumis la demande d'en prendre la décision. Choix du moteur
 *   plutôt qu'un circuit propre : mêmes besoins (étapes ordonnées, rôles
 *   paramétrables, échéances, historique) que la reprise de cours.
 * - L'issue du circuit (accordé, refusé, annulé) est appliquée à la demande
 *   dans la transaction qui clôt l'instance, puis notifiée à l'étudiant et à
 *   l'agent qui l'a saisie.
 * - Une seule demande en cours (brouillon ou instruction) par étudiant,
 *   garantie en base ; aucune période ne chevauche un congé déjà accordé.
 * - Un congé accordé qui couvre la date du jour rend l'étudiant irrégulier
 *   (`RegularityService`, S-01b).
 */
@Injectable()
export class CongesService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly storage: StorageService,
    private readonly notifications: NotificationsService,
    private readonly circuits: CircuitsService,
    @Inject(CONFIG_CONGES) private readonly config: ConfigConges,
  ) {}

  onModuleInit(): void {
    this.storage.enregistrerRegleAcces('CongeAcademique', async (utilisateur, fichier) => {
      if (!fichier.entityId) return false;
      const piece = await this.prisma.pieceConge.findUnique({
        where: { fichierId: fichier.id },
        select: { congeId: true, conge: { select: { etudiant: { select: { userId: true } } } } },
      });
      if (!piece || piece.congeId !== fichier.entityId) return false;
      return (
        this.aUnRole(utilisateur, this.config.rolesLecture) || piece.conge.etudiant.userId === utilisateur.id
      );
    });
    this.circuits.enregistrerIssue(CIRCUIT_CONGE, (tx, issue) => this.appliquerIssue(tx, issue));
  }

  rolesSaisie(): readonly string[] {
    return this.config.rolesSaisie;
  }

  rolesLecture(): readonly string[] {
    return this.config.rolesLecture;
  }

  // ── Constitution de la demande ───────────────────────────────────────────

  async creer(dto: CreerCongeDto, user: Appelant): Promise<CongeDetailDto> {
    const { debut, fin } = this.periode(dto.motif, dto.dateDebut, dto.dateFin);
    const etudiant = await this.prisma.etudiant.findUnique({
      where: { matriculeUnique: dto.matricule },
      select: {
        id: true,
        inscriptions: {
          where: { estActive: true },
          orderBy: { dateInscription: 'desc' },
          take: 1,
          select: { anneeId: true },
        },
      },
    });
    if (!etudiant) throw new NotFoundException('Étudiant introuvable pour ce matricule');
    const inscription = etudiant.inscriptions[0];
    if (!inscription) {
      throw new UnprocessableEntityException('L’étudiant n’a aucune inscription active : congé impossible');
    }

    const id = await this.prisma.$transaction(async (tx) => {
      await this.verrouillerEtudiant(tx, etudiant.id);
      const enCours = await tx.congeAcademique.findUnique({
        where: { etudiantEnCoursId: etudiant.id },
        select: { id: true },
      });
      if (enCours) {
        throw new ConflictException('Une demande de congé est déjà en cours pour cet étudiant');
      }
      await this.refuserChevauchement(tx, etudiant.id, debut, fin);
      const cree = await tx.congeAcademique.create({
        data: {
          etudiantId: etudiant.id,
          anneeId: inscription.anneeId,
          motif: dto.motif,
          justification: dto.justification,
          dateDebut: debut,
          dateFin: fin,
          etudiantEnCoursId: etudiant.id,
          saisieParId: user.id,
        },
        select: { id: true },
      });
      await this.audit.record(tx, {
        action: 'CREATE',
        entity: 'CongeAcademique',
        entityId: cree.id,
        actorId: user.id,
        details: {
          etudiantId: etudiant.id,
          motif: dto.motif,
          dateDebut: dto.dateDebut,
          dateFin: dto.dateFin,
        },
      });
      return cree.id;
    }, OPTIONS_TX);
    return this.detailInterne(id);
  }

  async modifier(id: string, dto: ModifierCongeDto, user: Appelant): Promise<CongeDetailDto> {
    await this.prisma.$transaction(async (tx) => {
      const actuel = await this.charger(tx, id, dto.version, [StatutCongeAcademique.BROUILLON], 'modifiée');
      await this.verrouillerEtudiant(tx, actuel.etudiantId);
      const motif = dto.motif ?? actuel.motif;
      const { debut, fin } = this.periode(
        motif,
        dto.dateDebut ?? texteDate(actuel.dateDebut),
        dto.dateFin ?? texteDate(actuel.dateFin),
      );
      await this.refuserChevauchement(tx, actuel.etudiantId, debut, fin);
      const data: Prisma.CongeAcademiqueUncheckedUpdateManyInput = {
        motif,
        justification: dto.justification ?? actuel.justification,
        dateDebut: debut,
        dateFin: fin,
      };
      await this.mettreAJour(tx, id, dto.version, data);
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'CongeAcademique',
        entityId: id,
        actorId: user.id,
        details: {
          operation: 'modification',
          avant: {
            motif: actuel.motif,
            dateDebut: texteDate(actuel.dateDebut),
            dateFin: texteDate(actuel.dateFin),
          },
          apres: { motif, dateDebut: texteDate(debut), dateFin: texteDate(fin) },
        },
      });
    }, OPTIONS_TX);
    return this.detailInterne(id);
  }

  /**
   * Joint une pièce déposée par `POST /fichiers` (B-04) pour cette demande
   * (`entity=CongeAcademique`, `entityId`), par le compte qui la joint.
   * Possible jusqu'à la décision ; aucun retrait.
   */
  async ajouterPiece(id: string, dto: AjouterPieceCongeDto, user: Appelant): Promise<PieceCongeDto> {
    const piece = await this.prisma.$transaction(async (tx) => {
      const conge = await tx.congeAcademique.findUnique({ where: { id }, select: { statut: true } });
      if (!conge) throw new NotFoundException(MESSAGE_INTROUVABLE);
      if (!STATUTS_EN_COURS.includes(conge.statut)) {
        throw new ConflictException('Pièce refusée : la demande est close');
      }
      const fichier = await tx.fichierStocke.findUnique({
        where: { id: dto.fichierId },
        select: { deposeParId: true, entity: true, entityId: true, pieceConge: { select: { id: true } } },
      });
      if (!fichier || fichier.deposeParId !== user.id) {
        throw new NotFoundException('Fichier introuvable parmi vos dépôts');
      }
      if (fichier.entity !== 'CongeAcademique' || fichier.entityId !== id) {
        throw new UnprocessableEntityException(
          'Le fichier doit être déposé pour cette demande (entity=CongeAcademique, entityId=identifiant de la demande)',
        );
      }
      if (fichier.pieceConge) throw new ConflictException('Fichier déjà joint à cette demande');
      const cree = await tx.pieceConge.create({
        data: { congeId: id, fichierId: dto.fichierId, ajouteParId: user.id },
        select: SELECT_PIECE,
      });
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'CongeAcademique',
        entityId: id,
        actorId: user.id,
        details: { operation: 'piece', fichierId: dto.fichierId },
      });
      return cree;
    }, OPTIONS_TX);
    return this.versPiece(piece);
  }

  /** Soumission : contrôle des pièces et de la période, lancement du circuit. */
  async soumettre(id: string, dto: VersionCongeDto, user: Appelant): Promise<CongeDetailDto> {
    await this.prisma.$transaction(async (tx) => {
      const actuel = await this.charger(tx, id, dto.version, [StatutCongeAcademique.BROUILLON], 'soumise');
      await this.verrouillerEtudiant(tx, actuel.etudiantId);
      if (!this.config.motifs.includes(actuel.motif)) {
        throw new UnprocessableEntityException(
          `Motif ${actuel.motif} retiré de la configuration : choisir un motif admis (${this.config.motifs.join(', ')})`,
        );
      }
      const duree = dureeJours(actuel.dateDebut, actuel.dateFin);
      if (duree > this.config.dureeMaxJours) {
        throw new UnprocessableEntityException(
          `Durée de ${duree} jours supérieure au maximum de ${this.config.dureeMaxJours} jours`,
        );
      }
      if (this.config.pieceObligatoire) {
        const pieces = await tx.pieceConge.count({ where: { congeId: id } });
        if (pieces === 0) {
          throw new UnprocessableEntityException(
            'Joindre au moins une pièce justificative avant la soumission',
          );
        }
      }
      await this.refuserChevauchement(tx, actuel.etudiantId, actuel.dateDebut, actuel.dateFin);
      const { nom, prenom } = actuel.etudiant.utilisateur;
      const instance = await this.circuits.demarrer(tx, {
        circuit: CIRCUIT_CONGE,
        objet: `Congé académique — ${prenom} ${nom} (${actuel.etudiant.matriculeUnique ?? 'sans matricule'})`,
        entity: 'CongeAcademique',
        entityId: id,
        initiateurId: user.id,
      });
      await this.mettreAJour(tx, id, dto.version, {
        statut: StatutCongeAcademique.EN_INSTRUCTION,
        instanceCircuitId: instance.id,
        soumisLe: new Date(),
      });
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'CongeAcademique',
        entityId: id,
        actorId: user.id,
        details: { operation: 'soumission', instanceCircuitId: instance.id },
      });
    }, OPTIONS_TX);
    return this.detailInterne(id);
  }

  /**
   * Annulation motivée. Un brouillon est annulé ici ; une demande en
   * instruction l'est en annulant son circuit (seul le compte qui l'a
   * soumise le peut, règle du moteur C-04), l'issue revenant à la demande.
   */
  async annuler(id: string, dto: AnnulerCongeDto, user: Appelant): Promise<CongeDetailDto> {
    const conge = await this.prisma.congeAcademique.findUnique({
      where: { id },
      select: { statut: true, version: true, instanceCircuitId: true },
    });
    if (!conge) throw new NotFoundException(MESSAGE_INTROUVABLE);
    if (conge.version !== dto.version) {
      throw new ConflictException('La demande a été modifiée entre-temps : relire avant d’agir');
    }
    if (conge.statut === StatutCongeAcademique.EN_INSTRUCTION && conge.instanceCircuitId) {
      const instance = await this.prisma.instanceCircuit.findUniqueOrThrow({
        where: { id: conge.instanceCircuitId },
        select: { version: true },
      });
      await this.circuits.annuler(
        conge.instanceCircuitId,
        { version: instance.version, motif: dto.motif },
        user,
      );
      return this.detailInterne(id);
    }
    await this.prisma.$transaction(async (tx) => {
      await this.charger(tx, id, dto.version, [StatutCongeAcademique.BROUILLON], 'annulée');
      await this.mettreAJour(tx, id, dto.version, {
        statut: StatutCongeAcademique.ANNULE,
        etudiantEnCoursId: null,
        annuleLe: new Date(),
        annuleParId: user.id,
        motifAnnulation: dto.motif,
      });
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'CongeAcademique',
        entityId: id,
        actorId: user.id,
        details: { operation: 'annulation', statutAvant: StatutCongeAcademique.BROUILLON },
      });
    }, OPTIONS_TX);
    return this.detailInterne(id);
  }

  // ── Issue du circuit ─────────────────────────────────────────────────────

  /** Appelé par le moteur de circuits dans la transaction qui clôt l'instance. */
  private async appliquerIssue(tx: Prisma.TransactionClient, issue: IssueInstanceCircuit): Promise<void> {
    const conge = await tx.congeAcademique.findUnique({
      where: { instanceCircuitId: issue.instanceId },
      select: SELECT_CONGE,
    });
    if (!conge || conge.id !== issue.entityId) {
      throw new Error(`Aucune demande de congé pour l'instance ${issue.instanceId}`);
    }
    if (conge.statut !== StatutCongeAcademique.EN_INSTRUCTION) {
      throw new ConflictException('La demande de congé n’est plus en instruction');
    }

    const maintenant = new Date();
    let data: Prisma.CongeAcademiqueUncheckedUpdateManyInput;
    let titre: string;
    if (issue.statut === 'ANNULE') {
      const instance = await tx.instanceCircuit.findUniqueOrThrow({
        where: { id: issue.instanceId },
        select: { motifAnnulation: true },
      });
      data = {
        statut: StatutCongeAcademique.ANNULE,
        annuleLe: maintenant,
        annuleParId: issue.acteurId,
        motifAnnulation: instance.motifAnnulation ?? 'Circuit annulé',
      };
      titre = 'Demande de congé académique annulée';
    } else {
      const derniere = await tx.decisionCircuit.findFirst({
        where: { instanceId: issue.instanceId },
        orderBy: { etapeIndex: 'desc' },
        select: { commentaire: true },
      });
      const accorde = issue.issue === 'ACCORDE';
      data = {
        statut: accorde ? StatutCongeAcademique.ACCORDE : StatutCongeAcademique.REFUSE,
        decideLe: maintenant,
        decideParId: issue.acteurId,
        commentaireDecision: derniere?.commentaire ?? null,
      };
      titre = accorde ? 'Congé académique accordé' : 'Congé académique refusé';
    }
    await this.mettreAJour(tx, conge.id, conge.version, { ...data, etudiantEnCoursId: null });
    await this.audit.record(tx, {
      action: 'UPDATE',
      entity: 'CongeAcademique',
      entityId: conge.id,
      actorId: issue.acteurId,
      details: { operation: 'issue', statut: data.statut, instanceCircuitId: issue.instanceId },
    });
    const periode = `du ${texteDate(conge.dateDebut)} au ${texteDate(conge.dateFin)}`;
    // Chacun reçoit le lien de son espace : celui de la Scolarité est fermé à l'étudiant.
    const liens = new Map([
      [conge.saisieParId, `/scolarite/conges/${conge.id}`],
      [conge.etudiant.userId, `/etudiant/conges/${conge.id}`],
    ]);
    liens.delete(issue.acteurId);
    for (const [destinataireId, lien] of liens) {
      await this.notifications.notifier(
        tx,
        {
          destinataireIds: [destinataireId],
          categorie: 'INSCRIPTION',
          titre,
          message: `${titre} (${conge.motif}, ${periode}).`,
          lien,
          entity: 'CongeAcademique',
          entityId: conge.id,
        },
        issue.acteurId,
      );
    }
  }

  // ── Lecture ──────────────────────────────────────────────────────────────

  async lister(query: ListCongesQueryDto): Promise<PaginatedCongesResponseDto> {
    const where: Prisma.CongeAcademiqueWhereInput = {
      statut: query.statut,
      etudiantId: query.etudiantId,
      anneeId: query.anneeId,
    };
    if (query.q) {
      const contient = { contains: query.q, mode: 'insensitive' as const };
      where.etudiant = {
        OR: [
          { matriculeUnique: contient },
          { utilisateur: { nom: contient } },
          { utilisateur: { prenom: contient } },
        ],
      };
    }
    return this.page(where, query);
  }

  /** Demandes de l'étudiant connecté, hors brouillons. */
  async miens(query: ListCongesQueryDto, user: Appelant): Promise<PaginatedCongesResponseDto> {
    const etudiant = await this.prisma.etudiant.findUnique({
      where: { userId: user.id },
      select: { id: true },
    });
    if (!etudiant) throw new NotFoundException('Aucune fiche étudiant pour ce compte');
    return this.page(
      {
        etudiantId: etudiant.id,
        statut: query.statut ?? { not: StatutCongeAcademique.BROUILLON },
      },
      query,
    );
  }

  /**
   * Détail : rôles de lecture, ou l'étudiant concerné (hors brouillon) ;
   * 404 pour tout autre compte, sans révéler l'existence de la demande.
   */
  async detail(id: string, user: Appelant): Promise<CongeDetailDto> {
    const detail = await this.detailInterne(id);
    if (this.aUnRole(user, this.config.rolesLecture)) return detail;
    const proprietaire = await this.prisma.etudiant.findFirst({
      where: { id: detail.etudiant.id, userId: user.id },
      select: { id: true },
    });
    if (!proprietaire || detail.statut === StatutCongeAcademique.BROUILLON) {
      throw new NotFoundException(MESSAGE_INTROUVABLE);
    }
    return detail;
  }

  // ── Outils ───────────────────────────────────────────────────────────────

  private async page(
    where: Prisma.CongeAcademiqueWhereInput,
    query: ListCongesQueryDto,
  ): Promise<PaginatedCongesResponseDto> {
    const { page, limit } = query;
    const [lignes, total] = await Promise.all([
      this.prisma.congeAcademique.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
        select: SELECT_CONGE,
      }),
      this.prisma.congeAcademique.count({ where }),
    ]);
    return {
      data: lignes.map((l) => this.versDto(l)),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  private async detailInterne(id: string): Promise<CongeDetailDto> {
    const conge = await this.prisma.congeAcademique.findUnique({
      where: { id },
      select: {
        ...SELECT_CONGE,
        pieces: { orderBy: { createdAt: 'asc' }, select: SELECT_PIECE },
        instanceCircuit: {
          select: { id: true, statut: true, etapeIndex: true, etapes: true, echeance: true },
        },
      },
    });
    if (!conge) throw new NotFoundException(MESSAGE_INTROUVABLE);
    const { pieces, instanceCircuit, ...ligne } = conge;
    let circuit: CongeDetailDto['circuit'] = null;
    if (instanceCircuit) {
      const etapes = instanceCircuit.etapes as unknown as { code: string }[];
      circuit = {
        instanceId: instanceCircuit.id,
        statut: instanceCircuit.statut,
        etapeEnCours:
          instanceCircuit.statut === StatutInstanceCircuit.EN_COURS
            ? (etapes[instanceCircuit.etapeIndex]?.code ?? null)
            : null,
        echeance: instanceCircuit.echeance,
      };
    }
    return { ...this.versDto(ligne), pieces: pieces.map((p) => this.versPiece(p)), circuit };
  }

  /** Motif admis, dates cohérentes, durée dans la limite : 400 ou 422 sinon. */
  private periode(motif: string, dateDebut: string, dateFin: string): { debut: Date; fin: Date } {
    if (!this.config.motifs.includes(motif)) {
      throw new BadRequestException(`Motif inconnu : motifs admis ${this.config.motifs.join(', ')}`);
    }
    const debut = versDate(dateDebut);
    const fin = versDate(dateFin);
    if (fin.getTime() < debut.getTime()) {
      throw new BadRequestException('dateFin doit être postérieure ou égale à dateDebut');
    }
    const duree = dureeJours(debut, fin);
    if (duree > this.config.dureeMaxJours) {
      throw new UnprocessableEntityException(
        `Durée de ${duree} jours supérieure au maximum de ${this.config.dureeMaxJours} jours`,
      );
    }
    return { debut, fin };
  }

  /** Un congé déjà accordé chevauchant la période : 409. */
  private async refuserChevauchement(
    tx: Prisma.TransactionClient,
    etudiantId: string,
    debut: Date,
    fin: Date,
  ): Promise<void> {
    const accorde = await tx.congeAcademique.findFirst({
      where: {
        etudiantId,
        statut: StatutCongeAcademique.ACCORDE,
        dateDebut: { lte: fin },
        dateFin: { gte: debut },
      },
      select: { dateDebut: true, dateFin: true },
    });
    if (accorde) {
      throw new ConflictException(
        `Période en chevauchement avec un congé déjà accordé (du ${texteDate(accorde.dateDebut)} au ${texteDate(accorde.dateFin)})`,
      );
    }
  }

  /** Sérialise les écritures d'un même étudiant (demande en cours, chevauchement). */
  private async verrouillerEtudiant(tx: Prisma.TransactionClient, etudiantId: string): Promise<void> {
    await tx.$queryRaw`SELECT id FROM "Etudiant" WHERE id = ${etudiantId} FOR UPDATE`;
  }

  private async charger(
    tx: Prisma.TransactionClient,
    id: string,
    version: number,
    statuts: readonly StatutCongeAcademique[],
    action: string,
  ): Promise<LigneConge> {
    const conge = await tx.congeAcademique.findUnique({ where: { id }, select: SELECT_CONGE });
    if (!conge) throw new NotFoundException(MESSAGE_INTROUVABLE);
    if (conge.version !== version) {
      throw new ConflictException('La demande a été modifiée entre-temps : relire avant d’agir');
    }
    if (!statuts.includes(conge.statut)) {
      throw new ConflictException(`La demande ne peut pas être ${action} (statut ${conge.statut})`);
    }
    return conge;
  }

  private async mettreAJour(
    tx: Prisma.TransactionClient,
    id: string,
    version: number,
    data: Prisma.CongeAcademiqueUncheckedUpdateManyInput,
  ): Promise<void> {
    const { count } = await tx.congeAcademique.updateMany({
      where: { id, version },
      data: { ...data, version: { increment: 1 } },
    });
    if (count === 0) {
      throw new ConflictException('La demande a été modifiée entre-temps : relire avant d’agir');
    }
  }

  private aUnRole(user: Pick<AuthenticatedUser, 'roles'>, roles: readonly string[]): boolean {
    return user.roles.some((role) => roles.includes(role));
  }

  private versDto(l: LigneConge): CongeDto {
    return {
      id: l.id,
      etudiant: {
        id: l.etudiant.id,
        matricule: l.etudiant.matriculeUnique,
        nom: l.etudiant.utilisateur.nom,
        prenom: l.etudiant.utilisateur.prenom,
      },
      anneeId: l.anneeId,
      motif: l.motif,
      justification: l.justification,
      dateDebut: texteDate(l.dateDebut),
      dateFin: texteDate(l.dateFin),
      dureeJours: dureeJours(l.dateDebut, l.dateFin),
      statut: l.statut,
      instanceCircuitId: l.instanceCircuitId,
      saisieParId: l.saisieParId,
      soumisLe: l.soumisLe,
      decideLe: l.decideLe,
      decideParId: l.decideParId,
      commentaireDecision: l.commentaireDecision,
      annuleLe: l.annuleLe,
      motifAnnulation: l.motifAnnulation,
      version: l.version,
      createdAt: l.createdAt,
    };
  }

  private versPiece(p: LignePiece): PieceCongeDto {
    return {
      fichierId: p.fichier.id,
      nomOriginal: p.fichier.nomOriginal,
      typeMime: p.fichier.typeMime,
      taille: p.fichier.taille,
      sha256: p.fichier.sha256,
      ajouteParId: p.ajouteParId,
      ajouteLe: p.createdAt,
    };
  }
}
