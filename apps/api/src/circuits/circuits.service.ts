import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  DecisionEtapeCircuit,
  InstanceCircuit,
  IssueCircuit,
  Prisma,
  StatutInstanceCircuit,
} from '@prisma/client';
import type { AuthenticatedUser } from '../auth/interfaces/auth.interfaces';
import { AuditService } from '../common/audit/audit.service';
import type { AuditEntity } from '../common/audit/audit.types';
import { PrismaService } from '../database/prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import type { NotificationWriteClient } from '../notifications/notifications.types';
import {
  CONFIG_CIRCUITS,
  type CircuitResolu,
  type ConfigCircuits,
  type EtapeCircuit,
} from './circuits.config';
import type { NatureEtapeCircuit } from './circuits.definitions';
import {
  AnnulerInstanceCircuitDto,
  DeciderEtapeDto,
  DefinitionCircuitDto,
  InstanceCircuitDetailDto,
  InstanceCircuitDto,
  ListATraiterQueryDto,
  ListInstancesCircuitQueryDto,
  PaginatedInstancesCircuitResponseDto,
  RelancesCircuitResponseDto,
} from './dto/circuits.dto';

type Appelant = Pick<AuthenticatedUser, 'id' | 'roles'>;

/** Lancement d'une instance par un module métier (ex. S-07 pour une reprise). */
export interface DemarrerCircuitInput {
  circuit: string;
  /** Intitulé lisible de l'objet traité (1 à 300 caractères). */
  objet: string;
  entity: AuditEntity;
  entityId: string;
  /** Contexte académique qui désigne les chefs de section et de département. */
  sectionId?: string;
  departementId?: string;
  initiateurId: string;
}

/** Fin d'une instance, transmise au module métier qui l'a lancée. */
export interface IssueInstanceCircuit {
  instanceId: string;
  circuit: string;
  entity: string;
  entityId: string;
  statut: 'TERMINE' | 'ANNULE';
  issue: IssueCircuit | null;
  /** Compte à l'origine de la fin (dernière décision ou annulation). */
  acteurId: string;
}

/** Appelé dans la transaction qui clôt l'instance : une erreur l'annule. */
export type GestionnaireIssueCircuit = (
  tx: Prisma.TransactionClient,
  issue: IssueInstanceCircuit,
) => Promise<void>;

/** Décisions admises par nature d'étape ; celles qui exigent un commentaire. */
const DECISIONS_PAR_NATURE: Record<NatureEtapeCircuit, readonly DecisionEtapeCircuit[]> = {
  AVIS: [DecisionEtapeCircuit.FAVORABLE, DecisionEtapeCircuit.DEFAVORABLE],
  DECISION: [DecisionEtapeCircuit.ACCORDE, DecisionEtapeCircuit.REFUSE],
  TRAITEMENT: [DecisionEtapeCircuit.FAIT],
};
const COMMENTAIRE_OBLIGATOIRE: readonly DecisionEtapeCircuit[] = [
  DecisionEtapeCircuit.DEFAVORABLE,
  DecisionEtapeCircuit.REFUSE,
];

/** Rôles dont la responsabilité dépend du contexte académique de l'instance. */
const ROLES_LOCAUX = ['CHEF_SECTION', 'CHEF_DEPARTEMENT', 'SECRETAIRE_DEPARTEMENT'] as const;
type RoleLocal = (typeof ROLES_LOCAUX)[number];
const estRoleLocal = (role: string): role is RoleLocal => (ROLES_LOCAUX as readonly string[]).includes(role);

const JOUR_MS = 24 * 60 * 60 * 1000;
const TITRE_MAX = 200;
const LOT_RELANCES = 200;

/** Rattachements d'un compte, lus sur sa fiche du personnel active. */
interface Rattachements {
  departementId: string | null;
  departementDirigeId: string | null;
  sectionIds: string[];
}

const RATTACHEMENTS_VIDES: Rattachements = { departementId: null, departementDirigeId: null, sectionIds: [] };

function tronquer(texte: string): string {
  return texte.length <= TITRE_MAX ? texte : `${texte.slice(0, TITRE_MAX - 1)}…`;
}

/** Date courte JJ/MM/AAAA (heure de Conakry = UTC). */
function dateCourte(date: Date): string {
  return date.toISOString().slice(0, 10).split('-').reverse().join('/');
}

/**
 * Moteur de circuits paramétrables (chantier C-04) : étapes ordonnées, rôles
 * responsables et délai par étape, décisions tracées, échéances et relances.
 *
 * - Une instance est lancée par un module métier (`demarrer`, dans sa
 *   transaction) pour un objet (`entity`, `entityId`) ; au plus une instance
 *   en cours par objet et par circuit. Les étapes sont figées au lancement.
 * - Chaque étape reçoit **une** décision de l'un de ses responsables, puis
 *   l'instance passe à la suivante ; la dernière clôt l'instance. Les
 *   responsables d'une étape sont les comptes actifs qui portent l'un de ses
 *   rôles ; pour un rôle local (chef de section, chef de département,
 *   secrétaire de département), seulement celui de la section ou du
 *   département de l'instance.
 * - Personne ne prend la décision (étape DECISION) d'une instance qu'il a
 *   lancée (séparation des rôles, REGLES).
 * - Une étape dont l'échéance est dépassée est en retard ; `relancer`
 *   notifie de nouveau ses responsables, au plus une fois par intervalle
 *   configuré (`POST /circuits/relances`, ou passage automatique `src/alertes`).
 * - Le module métier reçoit la fin de l'instance (`enregistrerIssue`) dans
 *   la transaction qui la clôt (ex. S-07 : reprise accordée ou refusée).
 */
@Injectable()
export class CircuitsService {
  private readonly logger = new Logger(CircuitsService.name);
  private readonly gestionnaires = new Map<string, GestionnaireIssueCircuit>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    @Inject(CONFIG_CIRCUITS) private readonly config: ConfigCircuits,
  ) {}

  rolesSuivi(): readonly string[] {
    return this.config.rolesSuivi;
  }

  definitions(): DefinitionCircuitDto[] {
    return Object.values(this.config.circuits).map((c) => ({
      code: c.code,
      libelle: c.libelle,
      etapes: c.etapes.map((e) => ({ ...e, roles: [...e.roles] })),
    }));
  }

  /** Une seule fonction par circuit : un second enregistrement est une erreur de programmation. */
  enregistrerIssue(circuit: string, gestionnaire: GestionnaireIssueCircuit): void {
    if (!this.config.circuits[circuit]) throw new Error(`Circuit inconnu : ${circuit}`);
    if (this.gestionnaires.has(circuit)) {
      throw new Error(`Gestionnaire d'issue déjà enregistré pour le circuit ${circuit}`);
    }
    this.gestionnaires.set(circuit, gestionnaire);
  }

  // ── Lancement (API interne) ──────────────────────────────────────────────

  /**
   * Lance une instance. Comme `notifier`, un module qui lance le circuit
   * dans sa transaction métier passe son `tx` ; avec `PrismaService`, le
   * service ouvre sa propre transaction. Aucun contrôle d'habilitation ici.
   */
  async demarrer(client: NotificationWriteClient, input: DemarrerCircuitInput): Promise<InstanceCircuitDto> {
    if ('$transaction' in client) {
      return client.$transaction((tx) => this.creer(tx, input));
    }
    return this.creer(client, input);
  }

  private async creer(
    tx: Prisma.TransactionClient,
    input: DemarrerCircuitInput,
  ): Promise<InstanceCircuitDto> {
    const definition = this.config.circuits[input.circuit];
    if (!definition) throw new Error(`Circuit inconnu : ${input.circuit}`);
    const objet = input.objet?.trim() ?? '';
    if (objet.length === 0 || objet.length > 300) {
      throw new Error('Objet de circuit invalide (1 à 300 caractères)');
    }
    const contexte = await this.contexte(tx, input.sectionId, input.departementId);

    const cle = `${definition.code}:${input.entity}:${input.entityId}`;
    const enCours = await tx.instanceCircuit.findUnique({
      where: { objetEnCours: cle },
      select: { id: true },
    });
    if (enCours) throw new ConflictException('Un circuit est déjà en cours pour cet objet');

    // Une étape confiée uniquement à des rôles locaux (chef de section, chef
    // ou secrétaire de département) n'a aucun responsable si le contexte ne
    // les désigne pas : filière sans section, section sans chef, département
    // sans directeur… L'instance resterait bloquée sur cette étape, sans que
    // personne puisse la décider ni la voir à traiter : refus au lancement,
    // dans la transaction du module métier (qui est donc annulée).
    const sansResponsable: string[] = [];
    for (const etape of definition.etapes) {
      if (!etape.roles.every(estRoleLocal)) continue;
      if ((await this.responsables(tx, contexte, etape)).length === 0) sansResponsable.push(etape.libelle);
    }
    if (sansResponsable.length > 0) {
      throw new UnprocessableEntityException(
        `Circuit impossible à lancer : aucun responsable désigné pour ${sansResponsable.join(', ')}. ` +
          'Renseigner la section ou le département et leur chef dans les référentiels.',
      );
    }

    const premiere = definition.etapes[0];
    const maintenant = new Date();
    const instance = await tx.instanceCircuit.create({
      data: {
        circuit: definition.code,
        objet,
        entity: input.entity,
        entityId: input.entityId,
        departementId: contexte.departementId,
        sectionId: contexte.sectionId,
        initiateurId: input.initiateurId,
        etapes: definition.etapes as unknown as Prisma.InputJsonArray,
        rolesEtape: premiere.roles,
        etapeDebutLe: maintenant,
        echeance: new Date(maintenant.getTime() + premiere.delaiJours * JOUR_MS),
        objetEnCours: cle,
      },
    });
    await this.audit.record(tx, {
      action: 'CREATE',
      entity: 'InstanceCircuit',
      entityId: instance.id,
      actorId: input.initiateurId,
      details: {
        circuit: definition.code,
        entity: input.entity,
        entityId: input.entityId,
        etape: premiere.code,
      },
    });
    await this.notifierEtape(tx, instance, definition, premiere, 'nouvelle');
    return this.versDto(instance, maintenant);
  }

  /** Section active (422 sinon) et département cohérents, ou 404. */
  private async contexte(
    tx: Prisma.TransactionClient,
    sectionId: string | undefined,
    departementId: string | undefined,
  ): Promise<{ sectionId: string | null; departementId: string | null }> {
    if (sectionId) {
      const section = await tx.sectionAcademique.findUnique({
        where: { id: sectionId },
        select: { actif: true, departementId: true },
      });
      if (!section) throw new NotFoundException('Section introuvable');
      if (!section.actif) throw new UnprocessableEntityException('Section fermée');
      if (departementId && departementId !== section.departementId) {
        throw new BadRequestException('La section n’appartient pas à ce département');
      }
      return { sectionId, departementId: section.departementId };
    }
    if (departementId) {
      const departement = await tx.departement.findUnique({
        where: { id: departementId },
        select: { id: true },
      });
      if (!departement) throw new NotFoundException('Département introuvable');
      return { sectionId: null, departementId };
    }
    return { sectionId: null, departementId: null };
  }

  // ── Décision d'étape ─────────────────────────────────────────────────────

  async decider(id: string, dto: DeciderEtapeDto, user: Appelant): Promise<InstanceCircuitDetailDto> {
    const rattachements = await this.rattachements(user.id);
    await this.prisma.$transaction(async (tx) => {
      const instance = await this.chargerEnCours(tx, id, dto.version);
      const etapes = this.etapes(instance);
      const etape = etapes[instance.etapeIndex];
      const role = this.roleExerce(user, instance, etape, rattachements);
      if (!role) throw new ForbiddenException('Vous n’êtes pas responsable de l’étape en cours');
      if (!DECISIONS_PAR_NATURE[etape.nature].includes(dto.decision)) {
        throw new BadRequestException(
          `Décision impossible à cette étape (${etape.nature}) : ${DECISIONS_PAR_NATURE[etape.nature].join(' ou ')}`,
        );
      }
      if (COMMENTAIRE_OBLIGATOIRE.includes(dto.decision) && !dto.commentaire) {
        throw new BadRequestException('Commentaire obligatoire pour un avis défavorable ou un refus');
      }
      if (etape.nature === 'DECISION' && instance.initiateurId === user.id) {
        throw new ForbiddenException('Vous ne pouvez pas décider d’une demande que vous avez lancée');
      }

      await tx.decisionCircuit.create({
        data: {
          instanceId: id,
          etapeIndex: instance.etapeIndex,
          etapeCode: etape.code,
          decision: dto.decision,
          commentaire: dto.commentaire ?? null,
          auteurId: user.id,
          roleExerce: role,
        },
      });

      const issue =
        dto.decision === DecisionEtapeCircuit.ACCORDE
          ? IssueCircuit.ACCORDE
          : dto.decision === DecisionEtapeCircuit.REFUSE
            ? IssueCircuit.REFUSE
            : instance.issue;
      const suivante = etapes[instance.etapeIndex + 1];
      const maintenant = new Date();
      const data: Prisma.InstanceCircuitUncheckedUpdateManyInput = suivante
        ? {
            etapeIndex: instance.etapeIndex + 1,
            rolesEtape: suivante.roles,
            etapeDebutLe: maintenant,
            echeance: new Date(maintenant.getTime() + suivante.delaiJours * JOUR_MS),
            relances: 0,
            derniereRelanceLe: null,
            issue,
          }
        : {
            etapeIndex: etapes.length,
            rolesEtape: [],
            echeance: null,
            statut: StatutInstanceCircuit.TERMINE,
            issue,
            closLe: maintenant,
            objetEnCours: null,
          };
      await this.mettreAJour(tx, id, dto.version, data);
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'InstanceCircuit',
        entityId: id,
        actorId: user.id,
        details: { operation: 'decision', etape: etape.code, decision: dto.decision, roleExerce: role },
      });

      const definition = this.definitionDe(instance);
      const apres = { ...instance, ...data } as InstanceCircuit;
      if (suivante) {
        await this.notifierEtape(tx, apres, definition, suivante, 'nouvelle');
      } else {
        await this.notifications.notifier(
          tx,
          {
            destinataireIds: [instance.initiateurId],
            categorie: definition.categorie,
            titre: tronquer(`${definition.libelle} — circuit terminé`),
            message: `${instance.objet}.${issue ? ` Issue : ${issue === IssueCircuit.ACCORDE ? 'accordé' : 'refusé'}.` : ''}`,
            lien: `/circuits/instances/${id}`,
            entity: 'InstanceCircuit',
            entityId: id,
          },
          user.id,
        );
        await this.signalerIssue(tx, instance, 'TERMINE', issue ?? null, user.id);
      }
    });
    return this.detail(id, user);
  }

  /** Annulation par le compte qui a lancé l'instance, motif obligatoire. */
  async annuler(id: string, dto: AnnulerInstanceCircuitDto, user: Appelant): Promise<InstanceCircuitDto> {
    const annulee = await this.prisma.$transaction(async (tx) => {
      const instance = await this.chargerEnCours(tx, id, dto.version);
      if (instance.initiateurId !== user.id) {
        throw new ForbiddenException('Seul le compte qui a lancé le circuit peut l’annuler');
      }
      await this.mettreAJour(tx, id, dto.version, {
        statut: StatutInstanceCircuit.ANNULE,
        motifAnnulation: dto.motif,
        closLe: new Date(),
        echeance: null,
        rolesEtape: [],
        objetEnCours: null,
      });
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'InstanceCircuit',
        entityId: id,
        actorId: user.id,
        details: { operation: 'annulation', etape: this.etapes(instance)[instance.etapeIndex].code },
      });
      await this.signalerIssue(tx, instance, 'ANNULE', null, user.id);
      return tx.instanceCircuit.findUniqueOrThrow({ where: { id } });
    });
    return this.versDto(annulee, new Date());
  }

  // ── Lecture ──────────────────────────────────────────────────────────────

  /** Instances en cours dont l'utilisateur est responsable de l'étape courante, échéance la plus proche d'abord. */
  async aTraiter(query: ListATraiterQueryDto, user: Appelant): Promise<PaginatedInstancesCircuitResponseDto> {
    const rattachements = await this.rattachements(user.id);
    const ou: Prisma.InstanceCircuitWhereInput[] = [];
    for (const role of user.roles) {
      const base = { rolesEtape: { has: role } };
      if (!estRoleLocal(role)) ou.push(base);
      else if (role === 'CHEF_SECTION' && rattachements.sectionIds.length > 0) {
        ou.push({ ...base, sectionId: { in: rattachements.sectionIds } });
      } else if (role === 'CHEF_DEPARTEMENT' && rattachements.departementDirigeId) {
        ou.push({ ...base, departementId: rattachements.departementDirigeId });
      } else if (role === 'SECRETAIRE_DEPARTEMENT' && rattachements.departementId) {
        ou.push({ ...base, departementId: rattachements.departementId });
      }
    }
    if (ou.length === 0) return this.page([], 0, query);
    const where: Prisma.InstanceCircuitWhereInput = {
      statut: StatutInstanceCircuit.EN_COURS,
      ...(query.circuit ? { circuit: query.circuit } : {}),
      OR: ou,
    };
    return this.listerOu(where, [{ echeance: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }], query);
  }

  /** Suivi de toutes les instances (rôles de suivi). */
  async lister(query: ListInstancesCircuitQueryDto): Promise<PaginatedInstancesCircuitResponseDto> {
    const maintenant = new Date();
    const where: Prisma.InstanceCircuitWhereInput = {
      ...(query.circuit ? { circuit: query.circuit } : {}),
      ...(query.statut ? { statut: query.statut } : {}),
      ...(query.enRetard === true
        ? { statut: StatutInstanceCircuit.EN_COURS, echeance: { lt: maintenant } }
        : {}),
      ...(query.enRetard === false
        ? { NOT: { statut: StatutInstanceCircuit.EN_COURS, echeance: { lt: maintenant } } }
        : {}),
    };
    return this.listerOu(where, [{ createdAt: 'desc' }, { id: 'asc' }], query);
  }

  /**
   * Détail et décisions : rôles de suivi, compte qui a lancé l'instance,
   * auteurs d'une décision et responsables de l'étape courante ; 404 sinon.
   */
  async detail(id: string, user: Appelant): Promise<InstanceCircuitDetailDto> {
    const instance = await this.prisma.instanceCircuit.findUnique({
      where: { id },
      include: { decisions: { orderBy: [{ etapeIndex: 'asc' }] } },
    });
    if (!instance) throw new NotFoundException('Instance de circuit introuvable');
    const lisible =
      user.roles.some((r) => this.config.rolesSuivi.includes(r)) ||
      instance.initiateurId === user.id ||
      instance.decisions.some((d) => d.auteurId === user.id) ||
      (instance.statut === StatutInstanceCircuit.EN_COURS &&
        this.roleExerce(
          user,
          instance,
          this.etapes(instance)[instance.etapeIndex],
          await this.rattachements(user.id),
        ) !== null);
    if (!lisible) throw new NotFoundException('Instance de circuit introuvable');
    const { decisions, ...reste } = instance;
    return {
      ...this.versDto(reste, new Date()),
      etapes: this.etapes(instance),
      decisions: decisions.map(({ instanceId: _i, ...d }) => d),
    };
  }

  // ── Relances ─────────────────────────────────────────────────────────────

  /**
   * Relance les étapes en retard : nouvelle notification aux responsables,
   * au plus une fois par `CIRCUITS_RELANCE_INTERVALLE_JOURS`. Une transaction
   * courte par instance ; une instance qui a changé d'étape ou a été relancée
   * entre-temps est ignorée.
   */
  async relancer(acteurId: string | null, maintenant = new Date()): Promise<RelancesCircuitResponseDto> {
    const seuil = new Date(maintenant.getTime() - this.config.relanceIntervalleJours * JOUR_MS);
    const pasRelanceeRecemment: Prisma.InstanceCircuitWhereInput = {
      OR: [{ derniereRelanceLe: null }, { derniereRelanceLe: { lt: seuil } }],
    };
    const candidates = await this.prisma.instanceCircuit.findMany({
      where: {
        statut: StatutInstanceCircuit.EN_COURS,
        echeance: { lt: maintenant },
        ...pasRelanceeRecemment,
      },
      orderBy: [{ echeance: 'asc' }, { id: 'asc' }],
      take: LOT_RELANCES,
    });
    let relancees = 0;
    let envoyees = 0;
    for (const candidate of candidates) {
      const envoi = await this.prisma.$transaction(async (tx) => {
        const { count } = await tx.instanceCircuit.updateMany({
          where: {
            id: candidate.id,
            etapeIndex: candidate.etapeIndex,
            statut: StatutInstanceCircuit.EN_COURS,
            // Relu à l'écriture : deux passages simultanés ne relancent pas deux fois.
            ...pasRelanceeRecemment,
          },
          data: { relances: { increment: 1 }, derniereRelanceLe: maintenant },
        });
        if (count !== 1) return null;
        const etape = this.etapes(candidate)[candidate.etapeIndex];
        const notifiees = await this.notifierEtape(
          tx,
          candidate,
          this.definitionDe(candidate),
          etape,
          'relance',
        );
        await this.audit.record(tx, {
          action: 'UPDATE',
          entity: 'InstanceCircuit',
          entityId: candidate.id,
          actorId: acteurId,
          details: { operation: 'relance', etape: etape.code, relances: candidate.relances + 1 },
        });
        return notifiees;
      });
      if (envoi !== null) {
        relancees += 1;
        envoyees += envoi;
      }
    }
    return { relancees, notifications: envoyees };
  }

  // ── Responsables ─────────────────────────────────────────────────────────

  /** Comptes actifs responsables d'une étape pour cette instance. */
  private async responsables(
    tx: Prisma.TransactionClient,
    instance: Pick<InstanceCircuit, 'sectionId' | 'departementId'>,
    etape: EtapeCircuit,
  ): Promise<string[]> {
    const ou: Prisma.UtilisateurWhereInput[] = [];
    for (const role of etape.roles) {
      const aLeRole = { roles: { some: { role: { nomRole: role } } } };
      if (!estRoleLocal(role)) ou.push(aLeRole);
      else if (role === 'CHEF_SECTION' && instance.sectionId) {
        ou.push({
          ...aLeRole,
          personnel: { actif: true, sectionsDirigees: { some: { id: instance.sectionId, actif: true } } },
        });
      } else if (role === 'CHEF_DEPARTEMENT' && instance.departementId) {
        ou.push({
          ...aLeRole,
          personnel: { actif: true, departementDirige: { id: instance.departementId } },
        });
      } else if (role === 'SECRETAIRE_DEPARTEMENT' && instance.departementId) {
        ou.push({ ...aLeRole, personnel: { actif: true, departementId: instance.departementId } });
      }
    }
    if (ou.length === 0) return [];
    const comptes = await tx.utilisateur.findMany({
      where: { estActif: true, OR: ou },
      select: { id: true },
      orderBy: { id: 'asc' },
    });
    return comptes.map((c) => c.id);
  }

  /** Rôle au titre duquel l'utilisateur agit sur l'étape, ou null. */
  private roleExerce(
    user: Appelant,
    instance: Pick<InstanceCircuit, 'sectionId' | 'departementId'>,
    etape: EtapeCircuit,
    r: Rattachements,
  ): string | null {
    for (const role of etape.roles) {
      if (!user.roles.includes(role)) continue;
      if (!estRoleLocal(role)) return role;
      if (role === 'CHEF_SECTION' && instance.sectionId && r.sectionIds.includes(instance.sectionId))
        return role;
      if (
        role === 'CHEF_DEPARTEMENT' &&
        instance.departementId &&
        r.departementDirigeId === instance.departementId
      ) {
        return role;
      }
      if (
        role === 'SECRETAIRE_DEPARTEMENT' &&
        instance.departementId &&
        r.departementId === instance.departementId
      ) {
        return role;
      }
    }
    return null;
  }

  private async rattachements(userId: string): Promise<Rattachements> {
    const fiche = await this.prisma.personnel.findUnique({
      where: { userId },
      select: {
        actif: true,
        departementId: true,
        departementDirige: { select: { id: true } },
        sectionsDirigees: { where: { actif: true }, select: { id: true } },
      },
    });
    if (!fiche?.actif) return RATTACHEMENTS_VIDES;
    return {
      departementId: fiche.departementId,
      departementDirigeId: fiche.departementDirige?.id ?? null,
      sectionIds: fiche.sectionsDirigees.map((s) => s.id),
    };
  }

  /** Notifie les responsables de l'étape ; renvoie le nombre de notifications. */
  private async notifierEtape(
    tx: Prisma.TransactionClient,
    instance: InstanceCircuit,
    definition: CircuitResolu,
    etape: EtapeCircuit,
    motif: 'nouvelle' | 'relance',
  ): Promise<number> {
    const destinataires = await this.responsables(tx, instance, etape);
    if (destinataires.length === 0) {
      this.logger.warn(
        `Circuit ${definition.code}, instance ${instance.id} : aucun responsable actif pour l'étape ${etape.code}`,
      );
      return 0;
    }
    const echeance = instance.echeance ? dateCourte(instance.echeance) : null;
    await this.notifications.notifier(
      tx,
      {
        destinataireIds: destinataires,
        categorie: definition.categorie,
        titre: tronquer(`${motif === 'relance' ? 'Relance — ' : ''}${definition.libelle} — ${etape.libelle}`),
        message:
          motif === 'relance'
            ? `${instance.objet}. Étape en retard (échéance du ${echeance}).`
            : `${instance.objet}. À traiter${echeance ? ` avant le ${echeance}` : ''}.`,
        lien: `/circuits/instances/${instance.id}`,
        entity: 'InstanceCircuit',
        entityId: instance.id,
      },
      null,
    );
    return destinataires.length;
  }

  // ── Outils ───────────────────────────────────────────────────────────────

  private async signalerIssue(
    tx: Prisma.TransactionClient,
    instance: InstanceCircuit,
    statut: 'TERMINE' | 'ANNULE',
    issue: IssueCircuit | null,
    acteurId: string,
  ): Promise<void> {
    const gestionnaire = this.gestionnaires.get(instance.circuit);
    if (!gestionnaire) return;
    await gestionnaire(tx, {
      instanceId: instance.id,
      circuit: instance.circuit,
      entity: instance.entity,
      entityId: instance.entityId,
      statut,
      issue,
      acteurId,
    });
  }

  private async chargerEnCours(
    tx: Prisma.TransactionClient,
    id: string,
    version: number,
  ): Promise<InstanceCircuit> {
    const instance = await tx.instanceCircuit.findUnique({ where: { id } });
    if (!instance) throw new NotFoundException('Instance de circuit introuvable');
    if (instance.statut !== StatutInstanceCircuit.EN_COURS) {
      throw new ConflictException('Circuit clos : plus aucune décision possible');
    }
    if (instance.version !== version) {
      throw new ConflictException('Le circuit a avancé entre-temps : relire puis recommencer');
    }
    return instance;
  }

  private async mettreAJour(
    tx: Prisma.TransactionClient,
    id: string,
    version: number,
    data: Prisma.InstanceCircuitUncheckedUpdateManyInput,
  ): Promise<void> {
    const { count } = await tx.instanceCircuit.updateMany({
      where: { id, version, statut: StatutInstanceCircuit.EN_COURS },
      data: { ...data, version: { increment: 1 } },
    });
    if (count !== 1) throw new ConflictException('Le circuit a avancé entre-temps : relire puis recommencer');
  }

  private etapes(instance: Pick<InstanceCircuit, 'etapes'>): EtapeCircuit[] {
    return instance.etapes as unknown as EtapeCircuit[];
  }

  /** Libellé et catégorie du circuit ; un circuit retiré de la configuration garde son code. */
  private definitionDe(instance: InstanceCircuit): CircuitResolu {
    return (
      this.config.circuits[instance.circuit] ?? {
        code: instance.circuit,
        libelle: instance.circuit,
        categorie: 'SYSTEME',
        etapes: this.etapes(instance),
      }
    );
  }

  private async listerOu(
    where: Prisma.InstanceCircuitWhereInput,
    orderBy: Prisma.InstanceCircuitOrderByWithRelationInput[],
    query: { page: number; limit: number },
  ): Promise<PaginatedInstancesCircuitResponseDto> {
    const [lignes, total] = await Promise.all([
      this.prisma.instanceCircuit.findMany({
        where,
        orderBy,
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.instanceCircuit.count({ where }),
    ]);
    return this.page(lignes, total, query);
  }

  private page(
    lignes: InstanceCircuit[],
    total: number,
    query: { page: number; limit: number },
  ): PaginatedInstancesCircuitResponseDto {
    const maintenant = new Date();
    return {
      data: lignes.map((l) => this.versDto(l, maintenant)),
      meta: { total, page: query.page, limit: query.limit, totalPages: Math.ceil(total / query.limit) },
    };
  }

  private versDto(i: InstanceCircuit, maintenant: Date): InstanceCircuitDto {
    const etapes = this.etapes(i);
    const enCours = i.statut === StatutInstanceCircuit.EN_COURS;
    return {
      id: i.id,
      circuit: i.circuit,
      objet: i.objet,
      entity: i.entity,
      entityId: i.entityId,
      departementId: i.departementId,
      sectionId: i.sectionId,
      initiateurId: i.initiateurId,
      statut: i.statut,
      issue: i.issue,
      etapeCourante: enCours ? (etapes[i.etapeIndex] ?? null) : null,
      etapeIndex: i.etapeIndex,
      etapeDebutLe: i.etapeDebutLe,
      echeance: i.echeance,
      enRetard: enCours && i.echeance !== null && i.echeance < maintenant,
      relances: i.relances,
      motifAnnulation: i.motifAnnulation,
      closLe: i.closLe,
      version: i.version,
      createdAt: i.createdAt,
    };
  }
}
