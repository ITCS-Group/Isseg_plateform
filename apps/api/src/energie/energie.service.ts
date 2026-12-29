import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { CategorieNotification, Prisma, TypeReleveCarburant } from '@prisma/client';
import type { AuthenticatedUser } from '../auth/interfaces/auth.interfaces';
import { AuditService } from '../common/audit/audit.service';
import { PrismaService } from '../database/prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import {
  AnnulerCoupureDto,
  AnnulerReleveCarburantDto,
  BilanEnergieDto,
  BilanEnergieQueryDto,
  CoupureCourantDto,
  CreerGroupeElectrogeneDto,
  DeclarerCoupureDto,
  GroupeElectrogeneDto,
  ListCoupuresQueryDto,
  ListGroupesElectrogenesQueryDto,
  ListRelevesCarburantQueryDto,
  ModifierGroupeElectrogeneDto,
  PaginatedCoupuresDto,
  PaginatedGroupesElectrogenesDto,
  PaginatedRelevesCarburantDto,
  ReleveCarburantDto,
  ReleveEtGroupeDto,
  SaisirReleveCarburantDto,
  TerminerCoupureDto,
} from './dto/energie.dto';
import { CONFIG_ENERGIE, type ConfigEnergie } from './energie.config';

type Appelant = Pick<AuthenticatedUser, 'id' | 'roles'>;
type Tx = Prisma.TransactionClient;
type Decimal = Prisma.Decimal;

/** Mêmes délais que les autres écritures concurrentes (attente d'un verrou de ligne). */
const OPTIONS_TX = { timeout: 10_000, maxWait: 5_000 };
/** Tolérance d'horloge entre le téléphone de saisie et le serveur. */
const TOLERANCE_HORLOGE_MS = 5 * 60_000;
/** Période maximale d'un bilan : une année (réponse légère, réseau lent). */
const BILAN_MAX_JOURS = 366;

const GROUPE_SELECT = {
  id: true,
  code: true,
  libelle: true,
  capaciteLitres: true,
  seuilAlerteLitres: true,
  alerteActive: true,
  actif: true,
  version: true,
  local: { select: { id: true, code: true, libelle: true, batiment: true } },
} satisfies Prisma.GroupeElectrogeneSelect;

const RELEVE_SELECT = {
  id: true,
  groupeId: true,
  type: true,
  releveLe: true,
  niveauLitres: true,
  quantiteLitres: true,
  montant: true,
  fournisseur: true,
  observations: true,
  saisiParId: true,
  annuleLe: true,
  motifAnnulation: true,
  createdAt: true,
} satisfies Prisma.ReleveCarburantSelect;

const COUPURE_SELECT = {
  id: true,
  debut: true,
  fin: true,
  groupeDemarre: true,
  observations: true,
  saisieParId: true,
  annuleeLe: true,
  motifAnnulation: true,
  version: true,
  createdAt: true,
  groupe: { select: { id: true, code: true, libelle: true } },
} satisfies Prisma.CoupureCourantSelect;

type LigneGroupe = Prisma.GroupeElectrogeneGetPayload<{ select: typeof GROUPE_SELECT }>;
type LigneReleve = Prisma.ReleveCarburantGetPayload<{ select: typeof RELEVE_SELECT }>;
type LigneCoupure = Prisma.CoupureCourantGetPayload<{ select: typeof COUPURE_SELECT }>;
type NiveauActuel = { niveauLitres: Decimal; releveLe: Date };

const GROUPE_INTROUVABLE = 'Groupe électrogène introuvable';
const RELEVE_INTROUVABLE = 'Relevé de carburant introuvable';
const COUPURE_INTROUVABLE = 'Coupure de courant introuvable';
const CLE_DEJA_UTILISEE = 'Clé d’idempotence déjà utilisée pour une autre saisie';
const MESSAGE_VERSION = 'L’enregistrement a été modifié entre-temps : relire puis recommencer';

const decimal = (valeur: string): Decimal => new Prisma.Decimal(valeur);
const texte = (valeur: Decimal): string => valeur.toFixed(2);

/**
 * Énergie — groupes électrogènes et coupures de courant (chantier MB-02).
 *
 * Source : entretien Groupe 6 — suivi du carburant du groupe électrogène et
 * des coupures. Relevés de niveau et livraisons par groupe, alerte de niveau
 * bas envoyée une seule fois tant que le niveau reste sous le seuil, journal
 * des coupures (début, fin, durée, groupe démarré ou non), bilan par période.
 *
 * Garanties : aucune suppression ni modification d'un relevé (annulation
 * motivée puis nouvelle saisie) ; le niveau courant et l'état d'alerte d'un
 * groupe sont recalculés sous verrou de sa ligne, dans la transaction de
 * l'écriture ; audit de chaque écriture. Module distinct des demandes de
 * travaux (MB-01), même catégorie de notification (TRAVAUX).
 */
@Injectable()
export class EnergieService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    @Inject(CONFIG_ENERGIE) private readonly config: ConfigEnergie,
  ) {}

  // ── Habilitations (gardes) ───────────────────────────────────────────────

  rolesSaisie(): readonly string[] {
    return this.config.rolesSaisie;
  }

  rolesGestion(): readonly string[] {
    return this.config.rolesGestion;
  }

  /** Lecteurs : toutes les listes de rôles de la configuration. */
  rolesLecteurs(): readonly string[] {
    const c = this.config;
    return [...new Set([...c.rolesSaisie, ...c.rolesGestion, ...c.rolesLecture, ...c.rolesAlerte])];
  }

  // ── Groupes électrogènes ─────────────────────────────────────────────────

  async creerGroupe(dto: CreerGroupeElectrogeneDto, user: Appelant): Promise<GroupeElectrogeneDto> {
    const capacite = decimal(dto.capaciteLitres);
    const seuil = dto.seuilAlerteLitres !== undefined ? decimal(dto.seuilAlerteLitres) : null;
    this.verifierCapaciteEtSeuil(capacite, seuil);
    try {
      const groupe = await this.prisma.$transaction(async (tx) => {
        if (dto.localId) await this.verifierLocal(tx, dto.localId);
        const cree = await tx.groupeElectrogene.create({
          data: {
            code: dto.code,
            libelle: dto.libelle,
            localId: dto.localId ?? null,
            capaciteLitres: capacite,
            seuilAlerteLitres: seuil,
          },
          select: GROUPE_SELECT,
        });
        await this.audit.record(tx, {
          action: 'CREATE',
          entity: 'GroupeElectrogene',
          entityId: cree.id,
          actorId: user.id,
          details: {
            code: cree.code,
            capaciteLitres: texte(cree.capaciteLitres),
            seuilAlerteLitres: seuil ? texte(seuil) : null,
          },
        });
        return cree;
      }, OPTIONS_TX);
      return this.versGroupe(groupe, null);
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new ConflictException('Ce code de groupe électrogène est déjà utilisé');
      }
      throw e;
    }
  }

  async modifierGroupe(
    id: string,
    dto: ModifierGroupeElectrogeneDto,
    user: Appelant,
  ): Promise<GroupeElectrogeneDto> {
    const groupe = await this.prisma.$transaction(async (tx) => {
      await this.verrouillerGroupe(tx, id);
      const avant = await tx.groupeElectrogene.findUniqueOrThrow({ where: { id }, select: GROUPE_SELECT });
      if (avant.version !== dto.version) throw new ConflictException(MESSAGE_VERSION);

      const capacite = dto.capaciteLitres !== undefined ? decimal(dto.capaciteLitres) : avant.capaciteLitres;
      const seuil =
        dto.seuilAlerteLitres === undefined
          ? avant.seuilAlerteLitres
          : dto.seuilAlerteLitres === null
            ? null
            : decimal(dto.seuilAlerteLitres);
      this.verifierCapaciteEtSeuil(capacite, seuil);
      if (dto.localId) await this.verifierLocal(tx, dto.localId);

      const data: Prisma.GroupeElectrogeneUpdateManyMutationInput & { localId?: string | null } = {
        ...(dto.libelle !== undefined ? { libelle: dto.libelle } : {}),
        ...(dto.localId !== undefined ? { localId: dto.localId } : {}),
        ...(dto.capaciteLitres !== undefined ? { capaciteLitres: capacite } : {}),
        ...(dto.seuilAlerteLitres !== undefined ? { seuilAlerteLitres: seuil } : {}),
        ...(dto.actif !== undefined ? { actif: dto.actif } : {}),
      };
      const { count } = await tx.groupeElectrogene.updateMany({
        where: { id, version: dto.version },
        data: { ...data, version: { increment: 1 } },
      });
      if (count !== 1) throw new ConflictException(MESSAGE_VERSION);
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'GroupeElectrogene',
        entityId: id,
        actorId: user.id,
        details: {
          avant: this.instantane(avant),
          apres: this.instantane({
            ...avant,
            libelle: dto.libelle ?? avant.libelle,
            capaciteLitres: capacite,
            seuilAlerteLitres: seuil,
            actif: dto.actif ?? avant.actif,
          }),
          ...(dto.localId !== undefined ? { localId: dto.localId } : {}),
        },
      });
      // Seuil, capacité ou mise en service changés : l'état d'alerte suit.
      await this.evaluerAlerte(tx, id, user.id);
      return tx.groupeElectrogene.findUniqueOrThrow({ where: { id }, select: GROUPE_SELECT });
    }, OPTIONS_TX);
    return this.versGroupe(groupe, await this.niveauActuel(this.prisma, id));
  }

  async listerGroupes(query: ListGroupesElectrogenesQueryDto): Promise<PaginatedGroupesElectrogenesDto> {
    const where: Prisma.GroupeElectrogeneWhereInput = {
      ...(query.actif ? { actif: query.actif === 'true' } : {}),
      ...(query.localId ? { localId: query.localId } : {}),
    };
    const { page, limit } = query;
    const [lignes, total] = await Promise.all([
      this.prisma.groupeElectrogene.findMany({
        where,
        select: GROUPE_SELECT,
        orderBy: [{ code: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.groupeElectrogene.count({ where }),
    ]);
    const niveaux = await this.niveauxActuels(lignes.map((l) => l.id));
    return {
      data: lignes.map((l) => this.versGroupe(l, niveaux.get(l.id) ?? null)),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  async detailGroupe(id: string): Promise<GroupeElectrogeneDto> {
    const groupe = await this.prisma.groupeElectrogene.findUnique({ where: { id }, select: GROUPE_SELECT });
    if (!groupe) throw new NotFoundException(GROUPE_INTROUVABLE);
    return this.versGroupe(groupe, await this.niveauActuel(this.prisma, id));
  }

  // ── Relevés de carburant ─────────────────────────────────────────────────

  async saisirReleve(
    groupeId: string,
    dto: SaisirReleveCarburantDto,
    user: Appelant,
  ): Promise<ReleveEtGroupeDto> {
    const releveLe = this.dansLePasse(dto.releveLe, 'releveLe');
    const niveau = decimal(dto.niveauLitres);
    const livraison = dto.type === TypeReleveCarburant.APPROVISIONNEMENT;
    if (!livraison && (dto.quantiteLitres !== undefined || dto.montant !== undefined || dto.fournisseur)) {
      throw new BadRequestException('Quantité, montant et fournisseur ne concernent qu’une livraison');
    }
    const quantite = livraison ? decimal(dto.quantiteLitres as string) : null;
    if (quantite !== null && quantite.lte(0)) {
      throw new BadRequestException('La quantité livrée doit être strictement positive');
    }

    return this.sansDoublon(
      dto.cleIdempotence,
      (cle) => this.rejouerReleve(cle, groupeId, user),
      () => this.creerReleve(groupeId, dto, { releveLe, niveau, livraison, quantite }, user),
    );
  }

  private async creerReleve(
    groupeId: string,
    dto: SaisirReleveCarburantDto,
    mesure: { releveLe: Date; niveau: Decimal; livraison: boolean; quantite: Decimal | null },
    user: Appelant,
  ): Promise<ReleveEtGroupeDto> {
    const { releveLe, niveau, livraison, quantite } = mesure;
    return this.prisma.$transaction(async (tx) => {
      await this.verrouillerGroupe(tx, groupeId);
      const groupe = await tx.groupeElectrogene.findUniqueOrThrow({
        where: { id: groupeId },
        select: GROUPE_SELECT,
      });
      if (!groupe.actif) throw new UnprocessableEntityException('Groupe électrogène hors service');
      if (niveau.gt(groupe.capaciteLitres)) {
        throw new UnprocessableEntityException(
          `Niveau supérieur à la capacité du réservoir (${texte(groupe.capaciteLitres)} L)`,
        );
      }
      if (quantite !== null && niveau.lt(quantite)) {
        throw new UnprocessableEntityException(
          'Après une livraison, le niveau ne peut être inférieur à la quantité livrée',
        );
      }
      const releve = await tx.releveCarburant.create({
        data: {
          groupeId,
          type: dto.type,
          releveLe,
          niveauLitres: niveau,
          quantiteLitres: quantite,
          montant: livraison && dto.montant !== undefined ? decimal(dto.montant) : null,
          fournisseur: livraison ? (dto.fournisseur ?? null) : null,
          observations: dto.observations ?? null,
          saisiParId: user.id,
          cleIdempotence: dto.cleIdempotence ?? null,
        },
        select: RELEVE_SELECT,
      });
      await this.audit.record(tx, {
        action: 'CREATE',
        entity: 'ReleveCarburant',
        entityId: releve.id,
        actorId: user.id,
        details: {
          groupeId,
          type: releve.type,
          niveauLitres: texte(niveau),
          quantiteLitres: quantite ? texte(quantite) : null,
        },
      });
      return this.releveEtGroupe(tx, releve, groupeId, user.id);
    }, OPTIONS_TX);
  }

  async annulerReleve(
    groupeId: string,
    releveId: string,
    dto: AnnulerReleveCarburantDto,
    user: Appelant,
  ): Promise<ReleveEtGroupeDto> {
    return this.prisma.$transaction(async (tx) => {
      await this.verrouillerGroupe(tx, groupeId);
      const releve = await tx.releveCarburant.findFirst({
        where: { id: releveId, groupeId },
        select: { annuleLe: true },
      });
      if (!releve) throw new NotFoundException(RELEVE_INTROUVABLE);
      if (releve.annuleLe) throw new ConflictException('Relevé déjà annulé');
      const { count } = await tx.releveCarburant.updateMany({
        where: { id: releveId, annuleLe: null },
        data: { annuleLe: new Date(), annuleParId: user.id, motifAnnulation: dto.motif },
      });
      if (count !== 1) throw new ConflictException('Relevé déjà annulé');
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'ReleveCarburant',
        entityId: releveId,
        actorId: user.id,
        details: { annulation: true, groupeId, motif: dto.motif },
      });
      const annule = await tx.releveCarburant.findUniqueOrThrow({
        where: { id: releveId },
        select: RELEVE_SELECT,
      });
      return this.releveEtGroupe(tx, annule, groupeId, user.id);
    }, OPTIONS_TX);
  }

  async listerReleves(
    groupeId: string,
    query: ListRelevesCarburantQueryDto,
  ): Promise<PaginatedRelevesCarburantDto> {
    await this.groupeExiste(groupeId);
    const periode = this.periode(query.du, query.au);
    const where: Prisma.ReleveCarburantWhereInput = {
      groupeId,
      ...(query.inclureAnnules === 'true' ? {} : { annuleLe: null }),
      ...(query.type ? { type: query.type } : {}),
      ...(periode ? { releveLe: periode } : {}),
    };
    const { page, limit } = query;
    const [lignes, total] = await Promise.all([
      this.prisma.releveCarburant.findMany({
        where,
        select: RELEVE_SELECT,
        orderBy: [{ releveLe: 'desc' }, { createdAt: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.releveCarburant.count({ where }),
    ]);
    return {
      data: lignes.map((l) => this.versReleve(l)),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  /**
   * Bilan d'un groupe sur une période : niveaux de début et de fin, livraisons,
   * consommation estimée (premier niveau + livraisons suivantes − dernier
   * niveau), coupures rattachées au groupe.
   */
  async bilan(groupeId: string, query: BilanEnergieQueryDto): Promise<BilanEnergieDto> {
    await this.groupeExiste(groupeId);
    const du = new Date(query.du);
    const au = new Date(query.au);
    if (du >= au) throw new BadRequestException('La date de fin doit suivre la date de début');
    if (au.getTime() - du.getTime() > BILAN_MAX_JOURS * 86_400_000) {
      throw new BadRequestException(`Période limitée à ${BILAN_MAX_JOURS} jours`);
    }
    const [releves, coupures] = await Promise.all([
      this.prisma.releveCarburant.findMany({
        where: { groupeId, annuleLe: null, releveLe: { gte: du, lte: au } },
        select: { niveauLitres: true, quantiteLitres: true, montant: true },
        orderBy: [{ releveLe: 'asc' }, { createdAt: 'asc' }],
      }),
      this.prisma.coupureCourant.findMany({
        where: { groupeId, annuleeLe: null, debut: { gte: du, lte: au } },
        select: { debut: true, fin: true, groupeDemarre: true },
      }),
    ]);

    const zero = new Prisma.Decimal(0);
    const livraisons = releves.filter((r) => r.quantiteLitres !== null);
    const premier = releves[0];
    const dernier = releves[releves.length - 1];
    let consommation: Decimal | null = null;
    if (releves.length >= 2) {
      const apports = releves.slice(1).reduce((somme, r) => somme.add(r.quantiteLitres ?? zero), zero);
      consommation = premier.niveauLitres.add(apports).sub(dernier.niveauLitres);
    }
    const terminees = coupures.filter((c) => c.fin !== null);
    return {
      groupeId,
      du,
      au,
      nombreReleves: releves.length,
      niveauDebutLitres: premier ? texte(premier.niveauLitres) : null,
      niveauFinLitres: dernier ? texte(dernier.niveauLitres) : null,
      consommationLitres: consommation ? texte(consommation) : null,
      approvisionnements: {
        nombre: livraisons.length,
        litres: texte(livraisons.reduce((s, r) => s.add(r.quantiteLitres ?? zero), zero)),
        montant: texte(livraisons.reduce((s, r) => s.add(r.montant ?? zero), zero)),
      },
      coupures: {
        nombre: coupures.length,
        enCours: coupures.length - terminees.length,
        dureeTotaleMinutes: terminees.reduce((s, c) => s + this.minutes(c.debut, c.fin as Date), 0),
        avecGroupeDemarre: coupures.filter((c) => c.groupeDemarre).length,
      },
    };
  }

  // ── Coupures de courant ──────────────────────────────────────────────────

  async declarerCoupure(dto: DeclarerCoupureDto, user: Appelant): Promise<CoupureCourantDto> {
    const debut = this.dansLePasse(dto.debut, 'debut');
    const fin = dto.fin !== undefined ? this.dansLePasse(dto.fin, 'fin') : null;
    if (fin && fin <= debut) throw new BadRequestException('La fin de la coupure doit suivre son début');
    if (dto.groupeDemarre && !dto.groupeId) {
      throw new BadRequestException('Indiquer le groupe électrogène démarré');
    }
    return this.sansDoublon(
      dto.cleIdempotence,
      (cle) => this.rejouerCoupure(cle, user),
      () => this.creerCoupure(dto, debut, fin, user),
    );
  }

  private async creerCoupure(
    dto: DeclarerCoupureDto,
    debut: Date,
    fin: Date | null,
    user: Appelant,
  ): Promise<CoupureCourantDto> {
    const coupure = await this.prisma.$transaction(async (tx) => {
      if (dto.groupeId) await this.groupeExiste(dto.groupeId, tx);
      const creee = await tx.coupureCourant.create({
        data: {
          debut,
          fin,
          groupeId: dto.groupeId ?? null,
          groupeDemarre: dto.groupeDemarre,
          observations: dto.observations ?? null,
          saisieParId: user.id,
          cleIdempotence: dto.cleIdempotence ?? null,
        },
        select: COUPURE_SELECT,
      });
      await this.audit.record(tx, {
        action: 'CREATE',
        entity: 'CoupureCourant',
        entityId: creee.id,
        actorId: user.id,
        details: { debut, fin, groupeId: dto.groupeId ?? null, groupeDemarre: dto.groupeDemarre },
      });
      return creee;
    }, OPTIONS_TX);
    return this.versCoupure(coupure);
  }

  async terminerCoupure(id: string, dto: TerminerCoupureDto, user: Appelant): Promise<CoupureCourantDto> {
    const fin = this.dansLePasse(dto.fin, 'fin');
    const coupure = await this.prisma.$transaction(async (tx) => {
      const avant = await tx.coupureCourant.findUnique({ where: { id }, select: COUPURE_SELECT });
      if (!avant) throw new NotFoundException(COUPURE_INTROUVABLE);
      if (avant.annuleeLe) throw new ConflictException('Coupure annulée');
      if (avant.fin) throw new ConflictException('Coupure déjà terminée');
      if (avant.version !== dto.version) throw new ConflictException(MESSAGE_VERSION);
      if (fin <= avant.debut) throw new BadRequestException('La fin de la coupure doit suivre son début');
      const groupeId = dto.groupeId ?? avant.groupe?.id ?? null;
      const groupeDemarre = dto.groupeDemarre ?? avant.groupeDemarre;
      if (groupeDemarre && !groupeId) throw new BadRequestException('Indiquer le groupe électrogène démarré');
      if (dto.groupeId) await this.groupeExiste(dto.groupeId, tx);

      const { count } = await tx.coupureCourant.updateMany({
        where: { id, version: dto.version, fin: null, annuleeLe: null },
        data: {
          fin,
          groupeId,
          groupeDemarre,
          ...(dto.observations !== undefined ? { observations: dto.observations } : {}),
          version: { increment: 1 },
        },
      });
      if (count !== 1) throw new ConflictException(MESSAGE_VERSION);
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'CoupureCourant',
        entityId: id,
        actorId: user.id,
        details: { fin, groupeId, groupeDemarre, dureeMinutes: this.minutes(avant.debut, fin) },
      });
      return tx.coupureCourant.findUniqueOrThrow({ where: { id }, select: COUPURE_SELECT });
    }, OPTIONS_TX);
    return this.versCoupure(coupure);
  }

  async annulerCoupure(id: string, dto: AnnulerCoupureDto, user: Appelant): Promise<CoupureCourantDto> {
    const coupure = await this.prisma.$transaction(async (tx) => {
      const avant = await tx.coupureCourant.findUnique({
        where: { id },
        select: { annuleeLe: true, version: true },
      });
      if (!avant) throw new NotFoundException(COUPURE_INTROUVABLE);
      if (avant.annuleeLe) throw new ConflictException('Coupure déjà annulée');
      const { count } = await tx.coupureCourant.updateMany({
        where: { id, version: dto.version, annuleeLe: null },
        data: {
          annuleeLe: new Date(),
          annuleeParId: user.id,
          motifAnnulation: dto.motif,
          version: { increment: 1 },
        },
      });
      if (count !== 1) throw new ConflictException(MESSAGE_VERSION);
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'CoupureCourant',
        entityId: id,
        actorId: user.id,
        details: { annulation: true, motif: dto.motif },
      });
      return tx.coupureCourant.findUniqueOrThrow({ where: { id }, select: COUPURE_SELECT });
    }, OPTIONS_TX);
    return this.versCoupure(coupure);
  }

  async listerCoupures(query: ListCoupuresQueryDto): Promise<PaginatedCoupuresDto> {
    const periode = this.periode(query.du, query.au);
    const where: Prisma.CoupureCourantWhereInput = {
      ...(query.inclureAnnulees === 'true' ? {} : { annuleeLe: null }),
      ...(query.groupeId ? { groupeId: query.groupeId } : {}),
      ...(query.enCours === 'true' ? { fin: null } : query.enCours === 'false' ? { fin: { not: null } } : {}),
      ...(periode ? { debut: periode } : {}),
    };
    const { page, limit } = query;
    const [lignes, total] = await Promise.all([
      this.prisma.coupureCourant.findMany({
        where,
        select: COUPURE_SELECT,
        orderBy: [{ debut: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.coupureCourant.count({ where }),
    ]);
    return {
      data: lignes.map((l) => this.versCoupure(l)),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  // ── Alerte de niveau bas ─────────────────────────────────────────────────

  /**
   * Recalcule l'état d'alerte d'un groupe (ligne verrouillée par l'appelant) :
   * niveau courant sous le seuil et alerte non encore envoyée → notification
   * des rôles d'alerte, une seule fois ; niveau revenu au-dessus du seuil (ou
   * groupe hors service) → alerte réarmée, sans notification.
   */
  private async evaluerAlerte(tx: Tx, groupeId: string, acteurId: string): Promise<void> {
    const groupe = await tx.groupeElectrogene.findUniqueOrThrow({
      where: { id: groupeId },
      select: GROUPE_SELECT,
    });
    const actuel = await this.niveauActuel(tx, groupeId);
    const seuil = this.seuilEffectif(groupe);
    const sousLeSeuil = groupe.actif && actuel !== null && actuel.niveauLitres.lt(seuil);

    if (sousLeSeuil && !groupe.alerteActive) {
      const { count } = await tx.groupeElectrogene.updateMany({
        where: { id: groupeId, alerteActive: false },
        data: { alerteActive: true },
      });
      if (count !== 1) return;
      const niveau = texte(actuel.niveauLitres);
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'GroupeElectrogene',
        entityId: groupeId,
        actorId: acteurId,
        details: { alerte: 'DECLENCHEE', niveauLitres: niveau, seuilLitres: texte(seuil) },
      });
      const destinataires = await tx.utilisateur.findMany({
        where: {
          estActif: true,
          id: { not: acteurId },
          roles: { some: { role: { nomRole: { in: [...this.config.rolesAlerte] } } } },
        },
        select: { id: true },
      });
      await this.notifications.notifier(
        tx,
        {
          destinataireIds: destinataires.map((d) => d.id),
          categorie: CategorieNotification.TRAVAUX,
          titre: `Carburant bas : ${groupe.code}`,
          message:
            `${groupe.code} (${groupe.libelle}) : ${niveau} L, ` +
            `sous le seuil d’alerte de ${texte(seuil)} L. Prévoir un approvisionnement.`,
          lien: `/energie/groupes-electrogenes/${groupeId}`,
          entity: 'GroupeElectrogene',
          entityId: groupeId,
        },
        acteurId,
      );
    } else if (!sousLeSeuil && groupe.alerteActive) {
      await tx.groupeElectrogene.updateMany({
        where: { id: groupeId, alerteActive: true },
        data: { alerteActive: false },
      });
    }
  }

  // ── Outils ───────────────────────────────────────────────────────────────

  private seuilEffectif(groupe: Pick<LigneGroupe, 'capaciteLitres' | 'seuilAlerteLitres'>): Decimal {
    return (
      groupe.seuilAlerteLitres ??
      groupe.capaciteLitres.mul(this.config.seuilAlertePourcent).div(100).toDecimalPlaces(2)
    );
  }

  private verifierCapaciteEtSeuil(capacite: Decimal, seuil: Decimal | null): void {
    if (capacite.lte(0)) throw new BadRequestException('La capacité doit être strictement positive');
    if (seuil !== null && (seuil.lte(0) || seuil.gte(capacite))) {
      throw new BadRequestException('Le seuil d’alerte doit être positif et inférieur à la capacité');
    }
  }

  private async verifierLocal(tx: Tx, localId: string): Promise<void> {
    const local = await tx.local.findUnique({ where: { id: localId }, select: { actif: true } });
    if (!local) throw new NotFoundException('Local introuvable');
    if (!local.actif) throw new UnprocessableEntityException('Local désactivé');
  }

  /**
   * Création protégée par la clé du client : après une coupure du réseau, le
   * même envoi rend la première saisie au lieu d'en ajouter une. L'unicité de
   * la clé en base départage deux envois simultanés.
   */
  private async sansDoublon<T>(
    cle: string | undefined,
    rejouer: (cle: string) => Promise<T | null>,
    creer: () => Promise<T>,
  ): Promise<T> {
    if (!cle) return creer();
    const existant = await rejouer(cle);
    if (existant) return existant;
    try {
      return await creer();
    } catch (erreur) {
      if (erreur instanceof Prisma.PrismaClientKnownRequestError && erreur.code === 'P2002') {
        const premier = await rejouer(cle);
        if (premier) return premier;
      }
      throw erreur;
    }
  }

  private async rejouerReleve(cle: string, groupeId: string, user: Appelant): Promise<ReleveEtGroupeDto | null> {
    const releve = await this.prisma.releveCarburant.findUnique({
      where: { cleIdempotence: cle },
      select: RELEVE_SELECT,
    });
    if (!releve) return null;
    if (releve.saisiParId !== user.id || releve.groupeId !== groupeId) {
      throw new ConflictException(CLE_DEJA_UTILISEE);
    }
    return { releve: this.versReleve(releve), groupe: await this.detailGroupe(groupeId) };
  }

  private async rejouerCoupure(cle: string, user: Appelant): Promise<CoupureCourantDto | null> {
    const coupure = await this.prisma.coupureCourant.findUnique({
      where: { cleIdempotence: cle },
      select: COUPURE_SELECT,
    });
    if (!coupure) return null;
    if (coupure.saisieParId !== user.id) throw new ConflictException(CLE_DEJA_UTILISEE);
    return this.versCoupure(coupure);
  }

  /** Verrou de la ligne du groupe : niveau courant et alerte calculés sans concurrence. */
  private async verrouillerGroupe(tx: Tx, id: string): Promise<void> {
    const lignes = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "GroupeElectrogene" WHERE id = ${id} FOR UPDATE`;
    if (lignes.length === 0) throw new NotFoundException(GROUPE_INTROUVABLE);
  }

  private async groupeExiste(id: string, client: Tx | PrismaService = this.prisma): Promise<void> {
    const groupe = await client.groupeElectrogene.findUnique({ where: { id }, select: { id: true } });
    if (!groupe) throw new NotFoundException(GROUPE_INTROUVABLE);
  }

  /** Dernier relevé en vigueur (le plus récent par date de relevé, puis de saisie). */
  private async niveauActuel(client: Tx | PrismaService, groupeId: string): Promise<NiveauActuel | null> {
    return client.releveCarburant.findFirst({
      where: { groupeId, annuleLe: null },
      select: { niveauLitres: true, releveLe: true },
      orderBy: [{ releveLe: 'desc' }, { createdAt: 'desc' }],
    });
  }

  /** Niveaux courants d'une page de groupes, en une requête (DISTINCT ON). */
  private async niveauxActuels(ids: string[]): Promise<Map<string, NiveauActuel>> {
    if (ids.length === 0) return new Map();
    const lignes = await this.prisma.$queryRaw<(NiveauActuel & { groupeId: string })[]>`
      SELECT DISTINCT ON ("groupeId") "groupeId", "niveauLitres", "releveLe"
      FROM "ReleveCarburant"
      WHERE "groupeId" = ANY(${ids}::text[]) AND "annuleLe" IS NULL
      ORDER BY "groupeId", "releveLe" DESC, "createdAt" DESC`;
    return new Map(
      lignes.map((l) => [
        l.groupeId,
        { niveauLitres: new Prisma.Decimal(l.niveauLitres), releveLe: l.releveLe },
      ]),
    );
  }

  private async releveEtGroupe(
    tx: Tx,
    releve: LigneReleve,
    groupeId: string,
    acteurId: string,
  ): Promise<ReleveEtGroupeDto> {
    await this.evaluerAlerte(tx, groupeId, acteurId);
    const groupe = await tx.groupeElectrogene.findUniqueOrThrow({
      where: { id: groupeId },
      select: GROUPE_SELECT,
    });
    return {
      releve: this.versReleve(releve),
      groupe: this.versGroupe(groupe, await this.niveauActuel(tx, groupeId)),
    };
  }

  /** Date passée (tolérance d'horloge de quelques minutes). */
  private dansLePasse(valeur: string, champ: string): Date {
    const date = new Date(valeur);
    if (date.getTime() > Date.now() + TOLERANCE_HORLOGE_MS) {
      throw new BadRequestException(`${champ} : date dans le futur`);
    }
    return date;
  }

  private periode(du?: string, au?: string): Prisma.DateTimeFilter | null {
    if (!du && !au) return null;
    const debut = du ? new Date(du) : undefined;
    const fin = au ? new Date(au) : undefined;
    if (debut && fin && debut > fin)
      throw new BadRequestException('La date de fin doit suivre la date de début');
    return { ...(debut ? { gte: debut } : {}), ...(fin ? { lte: fin } : {}) };
  }

  private minutes(debut: Date, fin: Date): number {
    return Math.round((fin.getTime() - debut.getTime()) / 60_000);
  }

  private instantane(g: Pick<LigneGroupe, 'libelle' | 'capaciteLitres' | 'seuilAlerteLitres' | 'actif'>) {
    return {
      libelle: g.libelle,
      capaciteLitres: texte(g.capaciteLitres),
      seuilAlerteLitres: g.seuilAlerteLitres ? texte(g.seuilAlerteLitres) : null,
      actif: g.actif,
    };
  }

  private versGroupe(g: LigneGroupe, actuel: NiveauActuel | null): GroupeElectrogeneDto {
    return {
      id: g.id,
      code: g.code,
      libelle: g.libelle,
      local: g.local,
      capaciteLitres: texte(g.capaciteLitres),
      seuilAlerteLitres: g.seuilAlerteLitres ? texte(g.seuilAlerteLitres) : null,
      seuilEffectifLitres: texte(this.seuilEffectif(g)),
      niveauActuelLitres: actuel ? texte(actuel.niveauLitres) : null,
      dernierReleveLe: actuel?.releveLe ?? null,
      alerteActive: g.alerteActive,
      actif: g.actif,
      version: g.version,
    };
  }

  private versReleve(r: LigneReleve): ReleveCarburantDto {
    return {
      ...r,
      niveauLitres: texte(r.niveauLitres),
      quantiteLitres: r.quantiteLitres ? texte(r.quantiteLitres) : null,
      montant: r.montant ? texte(r.montant) : null,
    };
  }

  private versCoupure(c: LigneCoupure): CoupureCourantDto {
    return { ...c, dureeMinutes: c.fin ? this.minutes(c.debut, c.fin) : null };
  }
}
