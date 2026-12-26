import {
  ConflictException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
  UnprocessableEntityException,
} from '@nestjs/common';
import { DecisionEtapeCircuit, IssueCircuit, Prisma, StatutAbandon, StatutInstanceCircuit } from '@prisma/client';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { CircuitsService, type IssueInstanceCircuit } from '../../circuits/circuits.service';
import { AuditService } from '../../common/audit/audit.service';
import { PaginationMetaDto } from '../../common/dto/pagination.dto';
import { PrismaService } from '../../database/prisma/prisma.service';
import { MoodleSyncService } from '../../lms-moodle/moodle-sync.service';
import { NotificationsService } from '../../notifications/notifications.service';
import { CONFIG_ABANDON, type ConfigAbandon } from './abandon.config';
import { AbandonListResponseDto } from './dto/abandon-list.response.dto';
import { AbandonDetailDto, AbandonLigneDto, AbandonResponseDto } from './dto/abandon.response.dto';
import { QueryAbandonDto } from './dto/query-abandon.dto';
import { SignalerAbandonDto } from './dto/signaler-abandon.dto';
import { isTransitionAllowed } from './state-machine';

/** Circuit de la demande de reprise (C-04). */
export const CIRCUIT_REPRISE = 'REPRISE_COURS';

/** Rôles qui consultent tous les abandons (en plus des rôles de demande). */
export const ROLES_GESTION_ABANDON: readonly string[] = ['SCOLARITE', 'ADMIN'];

const ROLE_ETUDIANT = 'ETUDIANT';
const OBJET_MAX = 300;

const ABANDON_SELECT = {
  id: true,
  etudiantId: true,
  anneeId: true,
  statut: true,
  dateConstat: true,
  signaleParId: true,
  dateDemandeReprise: true,
  dateDecisionReprise: true,
  decideParId: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.AbandonSelect;

/** Ligne lisible ; `userId` sert aux droits et n'est jamais renvoyé. */
const LIGNE_SELECT = {
  ...ABANDON_SELECT,
  etudiant: {
    select: {
      id: true,
      matriculeUnique: true,
      userId: true,
      utilisateur: { select: { nom: true, prenom: true } },
    },
  },
  anneeUniversitaire: { select: { id: true, libelle: true } },
} satisfies Prisma.AbandonSelect;

type LigneRow = Prisma.AbandonGetPayload<{ select: typeof LIGNE_SELECT }>;
type AbandonRow = Prisma.AbandonGetPayload<{ select: typeof ABANDON_SELECT }>;

type Appelant = Pick<AuthenticatedUser, 'id' | 'roles'>;

/**
 * Service du workflow Abandon (déclaration + reprise).
 *
 * Un Abandon.statut est la seule source de vérité de la machine à états
 * (state-machine.ts). Il est couplé à Inscription.estActive de l'inscription
 * correspondante (même étudiant, même année) :
 *  - signaler()              → CONSTATE           → Inscription.estActive = false
 *  - issue du circuit ACCORDE → REPRISE_ACCORDEE  → Inscription.estActive = true
 * Le contrôle de régularité existant (RegularityService) filtre sur
 * estActive : sans cette synchronisation, un étudiant en abandon non lié
 * resterait compté comme actif ailleurs dans le système.
 *
 * Reprise (S-07) : la demande lance le circuit `REPRISE_COURS` (C-04) dans
 * la même transaction ; section, département, décideur (paramétrable) et
 * Scolarité y interviennent tour à tour. L'issue du circuit, transmise dans
 * la transaction qui le clôt, fixe la reprise (accordée ou refusée) ; une
 * instance annulée retire la demande. Plus aucune décision directe.
 */
@Injectable()
export class AbandonService implements OnModuleInit {
  private readonly logger = new Logger(AbandonService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly moodle: MoodleSyncService,
    private readonly circuits: CircuitsService,
    private readonly notifications: NotificationsService,
    @Inject(CONFIG_ABANDON) private readonly config: ConfigAbandon,
  ) {}

  /**
   * Refuse de démarrer si le circuit configuré n'a plus d'étape de décision :
   * il se terminerait sans issue et la demande resterait en suspens. Puis
   * s'abonne à l'issue du circuit.
   */
  onModuleInit(): void {
    const definition = this.circuits.definitions().find((c) => c.code === CIRCUIT_REPRISE);
    if (!definition) throw new Error(`Circuit ${CIRCUIT_REPRISE} introuvable`);
    if (!definition.etapes.some((e) => e.nature === 'DECISION')) {
      throw new Error(
        `Circuit ${CIRCUIT_REPRISE} sans étape de décision : vérifier CIRCUIT_REPRISE_COURS_ETAPES`,
      );
    }
    this.circuits.enregistrerIssue(CIRCUIT_REPRISE, (tx, issue) => this.appliquerIssueReprise(tx, issue));
  }

  rolesDemandeReprise(): readonly string[] {
    return this.config.rolesDemandeReprise;
  }

  /** Rôles admis sur une demande de reprise, étudiant compris si autorisé. */
  rolesAdmisDemande(): readonly string[] {
    return this.config.demandeParEtudiant
      ? [...this.config.rolesDemandeReprise, ROLE_ETUDIANT]
      : this.config.rolesDemandeReprise;
  }

  /** Rôles admis sur la fiche d'un abandon (l'étudiant ne voit que le sien). */
  rolesAdmisLecture(): readonly string[] {
    return [...new Set([...ROLES_GESTION_ABANDON, ...this.rolesAdmisDemande()])];
  }

  // ── Lecture ───────────────────────────────────────────────────────────────

  async findAll(query: QueryAbandonDto, user: Appelant): Promise<AbandonListResponseDto> {
    return this.page({ etudiantId: query.etudiantId }, query, user);
  }

  /** Abandons de l'étudiant connecté ; un `etudiantId` demandé est ignoré. */
  async miens(query: QueryAbandonDto, user: Appelant): Promise<AbandonListResponseDto> {
    const etudiant = await this.prisma.etudiant.findUnique({
      where: { userId: user.id },
      select: { id: true },
    });
    if (!etudiant) throw new NotFoundException('Aucune fiche étudiant pour ce compte');
    return this.page({ etudiantId: etudiant.id }, query, user);
  }

  private async page(
    portee: Prisma.AbandonWhereInput,
    query: QueryAbandonDto,
    user: Appelant,
  ): Promise<AbandonListResponseDto> {
    const where: Prisma.AbandonWhereInput = { ...portee, statut: query.statut, anneeId: query.anneeId };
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

    const [rows, total] = await Promise.all([
      this.prisma.abandon.findMany({
        where,
        select: LIGNE_SELECT,
        orderBy: [{ dateConstat: 'desc' }, { id: 'asc' }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.abandon.count({ where }),
    ]);

    const meta: PaginationMetaDto = {
      total,
      page: query.page,
      limit: query.limit,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    };
    return { data: rows.map((r) => this.versLigne(r, user)), meta };
  }

  /**
   * Fiche d'un abandon. Sans `user` (appel interne) ou pour un rôle de
   * gestion ou de demande : tout abandon. Pour un étudiant : le sien
   * seulement, 404 sinon (l'existence d'un autre abandon n'est pas révélée).
   */
  async findOne(id: string, user?: Appelant): Promise<AbandonDetailDto> {
    const row = await this.prisma.abandon.findUnique({ where: { id }, select: LIGNE_SELECT });
    if (!row || (user && !this.peutAgirSur(user, row.etudiant.userId, this.rolesAdmisLecture()))) {
      throw new NotFoundException(`Abandon introuvable (id: ${id})`);
    }
    const [inscription, circuit] = await Promise.all([
      this.prisma.inscription.findUnique({
        where: { etudiantId_anneeId: { etudiantId: row.etudiantId, anneeId: row.anneeId } },
        select: { classe: { select: { id: true, libelle: true, niveau: true } } },
      }),
      this.dernierCircuit(id),
    ]);
    return {
      ...this.versLigne(row, user),
      instanceCircuitId: circuit?.instanceId ?? null,
      classe: inscription?.classe ?? null,
      circuit,
    };
  }

  // ── Signalement (création) ──────────────────────────────────────────────────

  /**
   * Signale un abandon : crée l'Abandon (statut CONSTATE) et désactive
   * l'inscription correspondante (même étudiant, même année).
   */
  async signaler(dto: SignalerAbandonDto, actorId: string): Promise<AbandonResponseDto> {
    const created = await this.prisma.$transaction(async (tx) => {
      const inscription = await tx.inscription.findUnique({
        where: { etudiantId_anneeId: { etudiantId: dto.etudiantId, anneeId: dto.anneeId } },
      });
      if (!inscription) {
        throw new NotFoundException(
          `Aucune inscription trouvée pour cet étudiant sur cette année (etudiantId: ${dto.etudiantId}, anneeId: ${dto.anneeId})`,
        );
      }

      let row: AbandonRow;
      try {
        row = await tx.abandon.create({
          data: { etudiantId: dto.etudiantId, anneeId: dto.anneeId, signaleParId: actorId },
          select: ABANDON_SELECT,
        });
      } catch (e) {
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
          throw new ConflictException(
            'Un abandon est déjà déclaré pour cet étudiant sur cette année universitaire',
          );
        }
        throw e;
      }

      await tx.inscription.update({
        where: { id: inscription.id },
        data: { estActive: false },
      });

      // Synchronisation Moodle (B-10b) : désinscription des cours Moodle de
      // la classe de l'année.
      await this.moodle.etudiantRetireDeAnnee(tx, dto.etudiantId, dto.anneeId);

      // `etudiantId` désigne l'étudiant concerné par l'abandon, jamais l'acteur :
      // c'est un agent de la scolarité authentifié qui signale.
      await this.audit.record(tx, {
        action: 'CREATE',
        entity: 'Abandon',
        entityId: row.id,
        actorId,
        details: {
          etudiantId: dto.etudiantId,
          anneeId: dto.anneeId,
          statut: row.statut,
          inscriptionDesactivee: inscription.id,
        },
      });

      return row;
    });

    this.logger.log(`Abandon signalé (id: ${created.id}) — inscription désactivée`);
    return this.toDto(created);
  }

  // ── Demande de reprise ─────────────────────────────────────────────────────

  /**
   * CONSTATE (ou REPRISE_REFUSEE, recours) → REPRISE_DEMANDEE, et lance le
   * circuit `REPRISE_COURS` dans la même transaction : si le circuit ne
   * démarre pas (section fermée, circuit déjà en cours…), rien n'est écrit.
   * Déposée par l'étudiant concerné (si autorisé) ou, en son nom, par un rôle
   * de demande ; l'auteur est l'initiateur du circuit et ne pourra donc pas
   * en prendre la décision.
   */
  async demanderReprise(id: string, user: Appelant): Promise<AbandonResponseDto> {
    const { row, instanceId } = await this.prisma.$transaction(async (tx) => {
      const current = await tx.abandon.findUnique({
        where: { id },
        select: {
          ...ABANDON_SELECT,
          etudiant: { select: { userId: true, utilisateur: { select: { nom: true, prenom: true } } } },
          anneeUniversitaire: { select: { libelle: true } },
        },
      });
      if (!current || !this.peutAgirSur(user, current.etudiant.userId, this.rolesAdmisDemande())) {
        throw new NotFoundException(`Abandon introuvable (id: ${id})`);
      }
      if (!isTransitionAllowed(current.statut, StatutAbandon.REPRISE_DEMANDEE)) {
        throw new UnprocessableEntityException(
          `Transition invalide : ${current.statut} → ${StatutAbandon.REPRISE_DEMANDEE}`,
        );
      }

      const result = await tx.abandon.updateMany({
        where: { id, statut: current.statut },
        data: { statut: StatutAbandon.REPRISE_DEMANDEE, dateDemandeReprise: new Date() },
      });
      if (result.count === 0) {
        throw new ConflictException("Conflit de concurrence : l'abandon a été modifié entre-temps");
      }

      const { nom, prenom } = current.etudiant.utilisateur;
      const objet = `Demande de reprise de cours — ${nom} ${prenom} (${current.anneeUniversitaire.libelle})`;
      const instance = await this.circuits.demarrer(tx, {
        circuit: CIRCUIT_REPRISE,
        objet: objet.length <= OBJET_MAX ? objet : `${objet.slice(0, OBJET_MAX - 1)}…`,
        entity: 'Abandon',
        entityId: id,
        ...(await this.contexteAcademique(tx, current.etudiantId, current.anneeId)),
        initiateurId: user.id,
      });

      // Seule trace de QUI a demandé la reprise : le modèle Abandon ne porte
      // aucun champ équivalent à signaleParId ou decideParId pour cette étape.
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'Abandon',
        entityId: id,
        actorId: user.id,
        details: {
          statutAvant: current.statut,
          statutApres: StatutAbandon.REPRISE_DEMANDEE,
          instanceCircuitId: instance.id,
        },
      });

      this.logger.log(
        `Abandon ${id} : ${current.statut} → ${StatutAbandon.REPRISE_DEMANDEE} (circuit ${instance.id})`,
      );
      return {
        row: await tx.abandon.findUniqueOrThrow({ where: { id }, select: ABANDON_SELECT }),
        instanceId: instance.id,
      };
    });
    return this.toDto(row, instanceId);
  }

  // ── Issue du circuit ───────────────────────────────────────────────────────

  /**
   * Appliquée dans la transaction qui clôt l'instance du circuit : une erreur
   * annule aussi la dernière décision (ou l'annulation) du circuit.
   * - TERMINE + ACCORDE : REPRISE_ACCORDEE, inscription réactivée, Moodle ;
   * - TERMINE + REFUSE : REPRISE_REFUSEE (un recours reste possible) ;
   * - ANNULE (demande retirée) : retour à l'état d'avant la demande.
   * Le décideur enregistré est l'auteur de l'étape de décision du circuit,
   * pas l'agent qui clôt la dernière étape. L'étudiant est notifié s'il n'a
   * pas lancé lui-même le circuit (le lanceur l'est déjà par C-04).
   */
  async appliquerIssueReprise(tx: Prisma.TransactionClient, issue: IssueInstanceCircuit): Promise<void> {
    if (issue.entity !== 'Abandon') {
      this.logger.warn(`Issue ${CIRCUIT_REPRISE} ignorée : objet ${issue.entity} inattendu`);
      return;
    }
    const current = await tx.abandon.findUnique({
      where: { id: issue.entityId },
      select: { ...ABANDON_SELECT, etudiant: { select: { userId: true } } },
    });
    if (!current) throw new NotFoundException(`Abandon introuvable (id: ${issue.entityId})`);
    if (current.statut !== StatutAbandon.REPRISE_DEMANDEE) {
      throw new ConflictException(
        `Abandon ${current.id} : aucune demande de reprise en cours (${current.statut})`,
      );
    }

    let target: StatutAbandon;
    let data: Prisma.AbandonUncheckedUpdateManyInput;
    if (issue.statut === 'ANNULE') {
      // Une décision antérieure n'existe qu'après un refus (l'accord est terminal).
      target = current.decideParId ? StatutAbandon.REPRISE_REFUSEE : StatutAbandon.CONSTATE;
      data = { statut: target };
    } else {
      if (!issue.issue) {
        throw new UnprocessableEntityException(`Circuit ${CIRCUIT_REPRISE} terminé sans décision`);
      }
      target =
        issue.issue === IssueCircuit.ACCORDE ? StatutAbandon.REPRISE_ACCORDEE : StatutAbandon.REPRISE_REFUSEE;
      const decision = await tx.decisionCircuit.findFirst({
        where: {
          instanceId: issue.instanceId,
          decision: { in: [DecisionEtapeCircuit.ACCORDE, DecisionEtapeCircuit.REFUSE] },
        },
        orderBy: { createdAt: 'desc' },
        select: { auteurId: true, createdAt: true },
      });
      data = {
        statut: target,
        decideParId: decision?.auteurId ?? issue.acteurId,
        dateDecisionReprise: decision?.createdAt ?? new Date(),
      };
    }
    if (!isTransitionAllowed(current.statut, target)) {
      throw new UnprocessableEntityException(`Transition invalide : ${current.statut} → ${target}`);
    }

    const result = await tx.abandon.updateMany({ where: { id: current.id, statut: current.statut }, data });
    if (result.count === 0) {
      throw new ConflictException("Conflit de concurrence : l'abandon a été modifié entre-temps");
    }

    if (target === StatutAbandon.REPRISE_ACCORDEE) {
      await tx.inscription.update({
        where: { etudiantId_anneeId: { etudiantId: current.etudiantId, anneeId: current.anneeId } },
        data: { estActive: true },
      });
      // Synchronisation Moodle (B-10b) : réinscription aux cours Moodle de
      // la classe de l'année.
      await this.moodle.etudiantActiveDansAnnee(tx, current.etudiantId, current.anneeId);
    }

    await this.audit.record(tx, {
      action: 'UPDATE',
      entity: 'Abandon',
      entityId: current.id,
      actorId: issue.acteurId,
      details: {
        operation: 'issue-circuit',
        instanceCircuitId: issue.instanceId,
        statutCircuit: issue.statut,
        issue: issue.issue,
        statutAvant: current.statut,
        statutApres: target,
        inscriptionReactivee: target === StatutAbandon.REPRISE_ACCORDEE,
      },
    });

    const instance = await tx.instanceCircuit.findUnique({
      where: { id: issue.instanceId },
      select: { initiateurId: true },
    });
    if (instance?.initiateurId !== current.etudiant.userId) {
      await this.notifications.notifier(
        tx,
        {
          destinataireIds: [current.etudiant.userId],
          categorie: 'INSCRIPTION',
          titre: 'Votre demande de reprise de cours',
          message: MESSAGES_ISSUE[target] ?? 'Votre demande de reprise a été traitée.',
          lien: `/abandons/${current.id}`,
          entity: 'Abandon',
          entityId: current.id,
        },
        issue.acteurId,
      );
    }

    this.logger.log(`Abandon ${current.id} : ${current.statut} → ${target} (circuit ${issue.instanceId})`);
  }

  // ── Interne ──────────────────────────────────────────────────────────────

  /**
   * Rôle de gestion ou de demande : tout abandon. Étudiant (sans autre rôle
   * admis) : seulement le sien, et seulement si son rôle est admis.
   */
  private peutAgirSur(user: Appelant, etudiantUserId: string, admis: readonly string[]): boolean {
    const roles = user.roles ?? [];
    if (roles.some((r) => r !== ROLE_ETUDIANT && admis.includes(r))) return true;
    return roles.includes(ROLE_ETUDIANT) && admis.includes(ROLE_ETUDIANT) && etudiantUserId === user.id;
  }

  /**
   * Section (si elle est ouverte) ou département de la filière de la classe
   * de l'année : ils désignent les chefs de section et de département du
   * circuit. Sans rattachement, ces étapes restent sans responsable local.
   */
  private async contexteAcademique(
    tx: Prisma.TransactionClient,
    etudiantId: string,
    anneeId: string,
  ): Promise<{ sectionId?: string; departementId?: string }> {
    const inscription = await tx.inscription.findUnique({
      where: { etudiantId_anneeId: { etudiantId, anneeId } },
      select: {
        classe: {
          select: {
            filiere: { select: { departementId: true, section: { select: { id: true, actif: true } } } },
          },
        },
      },
    });
    const filiere = inscription?.classe.filiere;
    if (!filiere) return {};
    if (filiere.section?.actif) return { sectionId: filiere.section.id };
    return filiere.departementId ? { departementId: filiere.departementId } : {};
  }

  /** Dernière demande de reprise, avec l'étape en cours tant que le circuit n'est pas clos. */
  private async dernierCircuit(abandonId: string): Promise<AbandonDetailDto['circuit']> {
    const instance = await this.prisma.instanceCircuit.findFirst({
      where: { circuit: CIRCUIT_REPRISE, entity: 'Abandon', entityId: abandonId },
      orderBy: { createdAt: 'desc' },
      select: { id: true, statut: true, etapeIndex: true, etapes: true, echeance: true },
    });
    if (!instance) return null;
    const etapes = instance.etapes as unknown as { libelle: string }[];
    return {
      instanceId: instance.id,
      etapeEnCours:
        instance.statut === StatutInstanceCircuit.EN_COURS ? (etapes[instance.etapeIndex]?.libelle ?? null) : null,
      echeance: instance.echeance,
    };
  }

  private versLigne(row: LigneRow, user?: Appelant): AbandonLigneDto {
    const { etudiant, anneeUniversitaire, ...abandon } = row;
    return {
      ...abandon,
      etudiant: { id: etudiant.id, matricule: etudiant.matriculeUnique, ...etudiant.utilisateur },
      annee: anneeUniversitaire,
      repriseDemandable:
        !!user &&
        isTransitionAllowed(row.statut, StatutAbandon.REPRISE_DEMANDEE) &&
        this.peutAgirSur(user, etudiant.userId, this.rolesAdmisDemande()),
    };
  }

  private toDto(row: AbandonRow, instanceCircuitId?: string | null): AbandonResponseDto {
    return instanceCircuitId === undefined ? { ...row } : { ...row, instanceCircuitId };
  }
}

const MESSAGES_ISSUE: Partial<Record<StatutAbandon, string>> = {
  [StatutAbandon.REPRISE_ACCORDEE]:
    'Votre demande de reprise de cours est accordée : votre inscription est réactivée.',
  [StatutAbandon.REPRISE_REFUSEE]:
    'Votre demande de reprise de cours est refusée. Un recours reste possible.',
  [StatutAbandon.CONSTATE]: 'Votre demande de reprise de cours a été retirée.',
};
