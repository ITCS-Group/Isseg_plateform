import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  CategorieNotification,
  Prisma,
  StatutSignalementScolarite,
  TypeSignalementScolarite,
} from '@prisma/client';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { AuditService } from '../../common/audit/audit.service';
import { PrismaService } from '../../database/prisma/prisma.service';
import { NotificationsService } from '../../notifications/notifications.service';
import { CONFIG_SIGNALEMENTS, type ConfigSignalements } from './signalements.config';
import {
  CloreSignalementDto,
  ContenuSignalementDto,
  CreerSignalementDto,
  ListSignalementsQueryDto,
  MesSignalementsQueryDto,
  PaginatedSignalementsResponseDto,
  SignalementDetailDto,
  SignalementDto,
  TransmettreSignalementDto,
} from './dto/signalements.dto';

type Appelant = Pick<AuthenticatedUser, 'id' | 'roles'>;
type Tx = Prisma.TransactionClient;

/** Même délais que les autres transactions à verrou (B-06, C-01, S-06). */
const OPTIONS_TX = { timeout: 10_000, maxWait: 5_000 };
const MESSAGE_INTROUVABLE = 'Signalement introuvable';
const MESSAGE_CONCURRENCE = 'Le signalement a été modifié entre-temps : relire avant d’agir';
const STATUTS_NON_CLOS: StatutSignalementScolarite[] = [
  StatutSignalementScolarite.OUVERT,
  StatutSignalementScolarite.TRANSMIS,
];
const LIBELLES: Record<TypeSignalementScolarite, string> = {
  ETAT_CIVIL: 'd’état civil',
  BOURSE: 'de bourse',
};

const SELECT_SIGNALEMENT = {
  id: true,
  etudiantId: true,
  type: true,
  champ: true,
  valeurConstatee: true,
  valeurAttendue: true,
  description: true,
  statut: true,
  signaleParId: true,
  transmisLe: true,
  transmisParId: true,
  transmisA: true,
  commentaireTransmission: true,
  closLe: true,
  closParId: true,
  motifCloture: true,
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
} satisfies Prisma.SignalementScolariteSelect;

type LigneSignalement = Prisma.SignalementScolariteGetPayload<{ select: typeof SELECT_SIGNALEMENT }>;

/** Liste : ni exposé ni valeurs (réponses légères), lus au détail. */
const SELECT_RESUME = {
  id: true,
  type: true,
  champ: true,
  statut: true,
  signaleParId: true,
  transmisLe: true,
  transmisA: true,
  closLe: true,
  version: true,
  createdAt: true,
  etudiant: SELECT_SIGNALEMENT.etudiant,
} satisfies Prisma.SignalementScolariteSelect;

type LigneResume = Prisma.SignalementScolariteGetPayload<{ select: typeof SELECT_RESUME }>;

type EtudiantCible = {
  id: string;
  userId: string;
  matriculeUnique: string | null;
  nom: string;
  prenom: string;
};

/**
 * Signalements d'état civil et de bourse (chantier S-09).
 *
 * - Dépôt par l'étudiant pour lui-même (`/mes-signalements`) ou par la
 *   Scolarité pour un étudiant désigné par son matricule. État civil : champ
 *   parmi ceux de la configuration, valeurs constatée et attendue. Bourse :
 *   exposé seul, purement déclaratif (aucun calcul, aucun paiement).
 * - Instruction par la Scolarité : transmission tracée (date, auteur,
 *   destinataire en texte libre — par défaut le service des examens pour
 *   l'état civil, qui n'a pas de rôle dans la plateforme), puis clôture
 *   motivée ; clôture directe possible. Aucune réouverture : un nouveau
 *   signalement se dépose.
 * - Aucune modification automatique de l'état civil de l'étudiant : la
 *   correction éventuelle reste un acte de la Scolarité, hors de ce module.
 * - Verrou optimiste (`version`), audit et notifications dans la même
 *   transaction ; l'exposé et les valeurs ne sont jamais copiés dans le
 *   journal ni dans les notifications (données personnelles).
 */
@Injectable()
export class SignalementsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    @Inject(CONFIG_SIGNALEMENTS) private readonly config: ConfigSignalements,
  ) {}

  rolesInstruction(): readonly string[] {
    return this.config.rolesInstruction;
  }

  rolesLecture(): readonly string[] {
    return this.config.rolesLecture;
  }

  // ── Dépôt ────────────────────────────────────────────────────────────────

  /** Signalement ouvert par la Scolarité ; l'étudiant en est notifié. */
  async creer(dto: CreerSignalementDto, user: Appelant): Promise<SignalementDetailDto> {
    const contenu = this.contenu(dto);
    const etudiant = await this.prisma.etudiant.findUnique({
      where: { matriculeUnique: dto.matricule },
      select: {
        id: true,
        userId: true,
        matriculeUnique: true,
        utilisateur: { select: { nom: true, prenom: true } },
      },
    });
    if (!etudiant) throw new NotFoundException('Étudiant introuvable pour ce matricule');
    const cible = { ...etudiant, ...etudiant.utilisateur };
    const id = await this.prisma.$transaction(async (tx) => {
      const cree = await this.enregistrer(tx, cible, contenu, user, 'SCOLARITE');
      await this.notifierEtudiant(
        tx,
        cible.userId,
        cree,
        `Signalement ${LIBELLES[contenu.type]} ouvert`,
        `La Scolarité a ouvert un signalement ${LIBELLES[contenu.type]} vous concernant.`,
        user.id,
      );
      return cree;
    }, OPTIONS_TX);
    return this.detailInterne(id);
  }

  /** Signalement déposé par l'étudiant connecté, pour lui-même ; la Scolarité en est notifiée. */
  async creerPourMoi(dto: ContenuSignalementDto, user: Appelant): Promise<SignalementDetailDto> {
    const contenu = this.contenu(dto);
    const etudiant = await this.prisma.etudiant.findUnique({
      where: { userId: user.id },
      select: {
        id: true,
        userId: true,
        matriculeUnique: true,
        utilisateur: { select: { nom: true, prenom: true } },
      },
    });
    if (!etudiant) throw new NotFoundException('Aucune fiche étudiant pour ce compte');
    const cible = { ...etudiant, ...etudiant.utilisateur };
    const id = await this.prisma.$transaction(async (tx) => {
      // Sérialise les dépôts d'un même étudiant : le plafond tient sous concurrence.
      await tx.$queryRaw`SELECT id FROM "Etudiant" WHERE id = ${etudiant.id} FOR UPDATE`;
      const ouverts = await tx.signalementScolarite.count({
        where: { etudiantId: etudiant.id, signaleParId: user.id, statut: { in: STATUTS_NON_CLOS } },
      });
      if (ouverts >= this.config.maxOuvertsEtudiant) {
        throw new UnprocessableEntityException(
          `Vous avez déjà ${ouverts} signalement(s) en cours (maximum ${this.config.maxOuvertsEtudiant}) : attendre leur traitement`,
        );
      }
      const cree = await this.enregistrer(tx, cible, contenu, user, 'ETUDIANT');
      await this.notifierInstructeurs(tx, cree, contenu.type, cible, user.id);
      return cree;
    }, OPTIONS_TX);
    return this.detailInterne(id);
  }

  // ── Instruction ──────────────────────────────────────────────────────────

  /**
   * Transmission à un service extérieur à la plateforme (le service des
   * examens pour l'état civil, par défaut) : tracée, sans rôle destinataire.
   */
  async transmettre(
    id: string,
    dto: TransmettreSignalementDto,
    user: Appelant,
  ): Promise<SignalementDetailDto> {
    await this.prisma.$transaction(async (tx) => {
      const actuel = await this.charger(tx, id, dto.version, [StatutSignalementScolarite.OUVERT], 'transmis');
      const destinataire =
        dto.destinataire ??
        (actuel.type === TypeSignalementScolarite.ETAT_CIVIL
          ? this.config.destinataireEtatCivil
          : this.config.destinataireBourse);
      if (!destinataire) {
        throw new UnprocessableEntityException(
          'Destinataire obligatoire : aucun destinataire par défaut n’est configuré pour ce type de signalement',
        );
      }
      await this.mettreAJour(tx, id, dto.version, {
        statut: StatutSignalementScolarite.TRANSMIS,
        transmisLe: new Date(),
        transmisParId: user.id,
        transmisA: destinataire,
        commentaireTransmission: dto.commentaire ?? null,
      });
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'SignalementScolarite',
        entityId: id,
        actorId: user.id,
        details: { operation: 'transmission', destinataire },
      });
      await this.notifierSuivi(
        tx,
        actuel,
        `Signalement ${LIBELLES[actuel.type]} transmis`,
        `Votre signalement ${LIBELLES[actuel.type]} a été transmis : ${destinataire}.`,
        user.id,
      );
    }, OPTIONS_TX);
    return this.detailInterne(id);
  }

  /** Clôture motivée d'un signalement ouvert ou transmis. */
  async clore(id: string, dto: CloreSignalementDto, user: Appelant): Promise<SignalementDetailDto> {
    await this.prisma.$transaction(async (tx) => {
      const actuel = await this.charger(tx, id, dto.version, STATUTS_NON_CLOS, 'clos');
      await this.mettreAJour(tx, id, dto.version, {
        statut: StatutSignalementScolarite.CLOS,
        closLe: new Date(),
        closParId: user.id,
        motifCloture: dto.motif,
      });
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'SignalementScolarite',
        entityId: id,
        actorId: user.id,
        details: { operation: 'cloture', statutAvant: actuel.statut },
      });
      await this.notifierSuivi(
        tx,
        actuel,
        `Signalement ${LIBELLES[actuel.type]} clos`,
        `Votre signalement ${LIBELLES[actuel.type]} a été clos. Motif : ${dto.motif}`,
        user.id,
      );
    }, OPTIONS_TX);
    return this.detailInterne(id);
  }

  // ── Lecture ──────────────────────────────────────────────────────────────

  async lister(query: ListSignalementsQueryDto): Promise<PaginatedSignalementsResponseDto> {
    const where: Prisma.SignalementScolariteWhereInput = {
      statut: query.statut,
      type: query.type,
      etudiantId: query.etudiantId,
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

  /** Signalements concernant l'étudiant connecté, qu'il les ait déposés ou non. */
  async miens(query: MesSignalementsQueryDto, user: Appelant): Promise<PaginatedSignalementsResponseDto> {
    const etudiant = await this.prisma.etudiant.findUnique({
      where: { userId: user.id },
      select: { id: true },
    });
    if (!etudiant) throw new NotFoundException('Aucune fiche étudiant pour ce compte');
    return this.page({ etudiantId: etudiant.id, statut: query.statut, type: query.type }, query);
  }

  /**
   * Détail : rôles de lecture, ou l'étudiant concerné ; 404 pour tout autre
   * compte, sans révéler l'existence du signalement.
   */
  async detail(id: string, user: Appelant): Promise<SignalementDetailDto> {
    const ligne = await this.prisma.signalementScolarite.findUnique({
      where: { id },
      select: SELECT_SIGNALEMENT,
    });
    if (!ligne) throw new NotFoundException(MESSAGE_INTROUVABLE);
    if (!this.aUnRole(user, this.config.rolesLecture) && ligne.etudiant.userId !== user.id) {
      throw new NotFoundException(MESSAGE_INTROUVABLE);
    }
    return this.versDetail(ligne);
  }

  // ── Outils ───────────────────────────────────────────────────────────────

  /** Contrôle du contenu selon le type : 400 si incohérent. */
  private contenu(dto: ContenuSignalementDto): {
    type: TypeSignalementScolarite;
    champ: string | null;
    valeurConstatee: string | null;
    valeurAttendue: string | null;
    description: string;
  } {
    if (dto.type === TypeSignalementScolarite.BOURSE) {
      if (dto.champ !== undefined || dto.valeurConstatee !== undefined || dto.valeurAttendue !== undefined) {
        throw new BadRequestException(
          'Signalement de bourse : ni champ ni valeurs (signalement déclaratif, exposé seul)',
        );
      }
      return {
        type: dto.type,
        champ: null,
        valeurConstatee: null,
        valeurAttendue: null,
        description: dto.description,
      };
    }
    if (!dto.champ || !dto.valeurConstatee || !dto.valeurAttendue) {
      throw new BadRequestException(
        'Signalement d’état civil : champ, valeur constatée et valeur attendue obligatoires',
      );
    }
    if (!this.config.champsEtatCivil.includes(dto.champ)) {
      throw new BadRequestException(
        `Champ d’état civil inconnu : champs admis ${this.config.champsEtatCivil.join(', ')}`,
      );
    }
    return {
      type: dto.type,
      champ: dto.champ,
      valeurConstatee: dto.valeurConstatee,
      valeurAttendue: dto.valeurAttendue,
      description: dto.description,
    };
  }

  private async enregistrer(
    tx: Tx,
    etudiant: EtudiantCible,
    contenu: ReturnType<SignalementsService['contenu']>,
    user: Appelant,
    origine: 'ETUDIANT' | 'SCOLARITE',
  ): Promise<string> {
    const cree = await tx.signalementScolarite.create({
      data: { etudiantId: etudiant.id, signaleParId: user.id, ...contenu },
      select: { id: true },
    });
    // Ni exposé ni valeurs dans le journal : données personnelles.
    await this.audit.record(tx, {
      action: 'CREATE',
      entity: 'SignalementScolarite',
      entityId: cree.id,
      actorId: user.id,
      details: { etudiantId: etudiant.id, type: contenu.type, champ: contenu.champ, origine },
    });
    return cree.id;
  }

  /** Dépôt par un étudiant : comptes actifs des rôles d'instruction. */
  private async notifierInstructeurs(
    tx: Tx,
    id: string,
    type: TypeSignalementScolarite,
    etudiant: EtudiantCible,
    acteurId: string,
  ): Promise<void> {
    const comptes = await tx.utilisateur.findMany({
      where: {
        estActif: true,
        id: { not: acteurId },
        roles: { some: { role: { nomRole: { in: [...this.config.rolesInstruction] } } } },
      },
      select: { id: true },
    });
    await this.notifications.notifier(
      tx,
      {
        destinataireIds: comptes.map((c) => c.id),
        categorie: CategorieNotification.INSCRIPTION,
        titre: `Nouveau signalement ${LIBELLES[type]}`,
        message: `Signalement ${LIBELLES[type]} déposé par ${etudiant.prenom} ${etudiant.nom} (${etudiant.matriculeUnique ?? 'sans matricule'}).`,
        lien: `/scolarite/signalements/${id}`,
        entity: 'SignalementScolarite',
        entityId: id,
      },
      acteurId,
    );
  }

  private async notifierEtudiant(
    tx: Tx,
    destinataireId: string,
    id: string,
    titre: string,
    message: string,
    acteurId: string,
  ): Promise<void> {
    if (destinataireId === acteurId) return;
    await this.notifications.notifier(
      tx,
      {
        destinataireIds: [destinataireId],
        categorie: CategorieNotification.INSCRIPTION,
        titre,
        message,
        lien: `/etudiant/signalements/${id}`,
        entity: 'SignalementScolarite',
        entityId: id,
      },
      acteurId,
    );
  }

  /** Transmission et clôture : l'étudiant concerné, et l'agent qui a ouvert le signalement. */
  private async notifierSuivi(
    tx: Tx,
    signalement: LigneSignalement,
    titre: string,
    message: string,
    acteurId: string,
  ): Promise<void> {
    const etudiantUserId = signalement.etudiant.userId;
    await this.notifierEtudiant(tx, etudiantUserId, signalement.id, titre, message, acteurId);
    const agent = signalement.signaleParId;
    if (agent === etudiantUserId || agent === acteurId) return;
    const { prenom, nom } = signalement.etudiant.utilisateur;
    await this.notifications.notifier(
      tx,
      {
        destinataireIds: [agent],
        categorie: CategorieNotification.INSCRIPTION,
        titre,
        message: `${titre} (${prenom} ${nom}).`,
        lien: `/scolarite/signalements/${signalement.id}`,
        entity: 'SignalementScolarite',
        entityId: signalement.id,
      },
      acteurId,
    );
  }

  private async page(
    where: Prisma.SignalementScolariteWhereInput,
    query: { page: number; limit: number },
  ): Promise<PaginatedSignalementsResponseDto> {
    const { page, limit } = query;
    const [lignes, total] = await Promise.all([
      this.prisma.signalementScolarite.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
        select: SELECT_RESUME,
      }),
      this.prisma.signalementScolarite.count({ where }),
    ]);
    return {
      data: lignes.map((l) => this.versDto(l)),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  private async detailInterne(id: string): Promise<SignalementDetailDto> {
    const ligne = await this.prisma.signalementScolarite.findUnique({
      where: { id },
      select: SELECT_SIGNALEMENT,
    });
    if (!ligne) throw new NotFoundException(MESSAGE_INTROUVABLE);
    return this.versDetail(ligne);
  }

  private async charger(
    tx: Tx,
    id: string,
    version: number,
    statuts: readonly StatutSignalementScolarite[],
    action: string,
  ): Promise<LigneSignalement> {
    const ligne = await tx.signalementScolarite.findUnique({ where: { id }, select: SELECT_SIGNALEMENT });
    if (!ligne) throw new NotFoundException(MESSAGE_INTROUVABLE);
    if (ligne.version !== version) throw new ConflictException(MESSAGE_CONCURRENCE);
    if (!statuts.includes(ligne.statut)) {
      throw new ConflictException(`Le signalement ne peut pas être ${action} (statut ${ligne.statut})`);
    }
    return ligne;
  }

  private async mettreAJour(
    tx: Tx,
    id: string,
    version: number,
    data: Prisma.SignalementScolariteUncheckedUpdateManyInput,
  ): Promise<void> {
    const { count } = await tx.signalementScolarite.updateMany({
      where: { id, version },
      data: { ...data, version: { increment: 1 } },
    });
    if (count === 0) throw new ConflictException(MESSAGE_CONCURRENCE);
  }

  private aUnRole(user: Pick<AuthenticatedUser, 'roles'>, roles: readonly string[]): boolean {
    return user.roles.some((role) => roles.includes(role));
  }

  private versDto(l: LigneResume): SignalementDto {
    return {
      id: l.id,
      etudiant: {
        id: l.etudiant.id,
        matricule: l.etudiant.matriculeUnique,
        nom: l.etudiant.utilisateur.nom,
        prenom: l.etudiant.utilisateur.prenom,
      },
      type: l.type,
      champ: l.champ,
      statut: l.statut,
      signaleParId: l.signaleParId,
      parEtudiant: l.signaleParId === l.etudiant.userId,
      transmisLe: l.transmisLe,
      transmisA: l.transmisA,
      closLe: l.closLe,
      version: l.version,
      createdAt: l.createdAt,
    };
  }

  private versDetail(l: LigneSignalement): SignalementDetailDto {
    return {
      ...this.versDto(l),
      valeurConstatee: l.valeurConstatee,
      valeurAttendue: l.valeurAttendue,
      description: l.description,
      transmisParId: l.transmisParId,
      commentaireTransmission: l.commentaireTransmission,
      closParId: l.closParId,
      motifCloture: l.motifCloture,
    };
  }
}
