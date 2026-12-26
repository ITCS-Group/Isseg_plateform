import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  OnModuleInit,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Prisma, RegistreCourrier, StatutCourrier } from '@prisma/client';
import type { AuthenticatedUser } from '../auth/interfaces/auth.interfaces';
import { AuditService } from '../common/audit/audit.service';
import { PrismaService } from '../database/prisma/prisma.service';
import { NumerotationService } from '../documents/numerotation.service';
import { StorageService } from '../storage/storage.service';
import { CONFIG_COURRIER, type ConfigCourrier } from './courrier.config';
import {
  AjouterPieceCourrierDto,
  AnnulerCourrierDto,
  CorrigerCourrierDto,
  CourrierDetailDto,
  CourrierResponseDto,
  CreerCourrierDto,
  ListCourriersQueryDto,
  PaginatedCourriersResponseDto,
  PieceCourrierDto,
} from './dto/courrier.dto';

type Appelant = Pick<AuthenticatedUser, 'id' | 'roles'>;

/**
 * Registre de numérotation (B-06a) de chaque registre du courrier. Créés par
 * l'administrateur (`POST /registres-numerotation`), qui choisit le préfixe
 * (par exemple ARR, DEP, ACT) : aucun n'est créé par le seed.
 */
export const REGISTRES_NUMEROTATION_COURRIER: Readonly<Record<RegistreCourrier, string>> = Object.freeze({
  ARRIVEE: 'COURRIER_ARRIVEE',
  DEPART: 'COURRIER_DEPART',
  ACTE: 'ACTES_DG',
});

/** Champs corrigeables, dans l'ordre de l'historique. */
const CHAMPS_CORRIGEABLES = [
  'rubrique',
  'objet',
  'correspondant',
  'numeroOrigine',
  'dateCourrier',
  'observations',
] as const;
type ChampCorrigeable = (typeof CHAMPS_CORRIGEABLES)[number];

const COURRIER_SELECT = {
  id: true,
  registre: true,
  numero: true,
  annee: true,
  sequence: true,
  rubrique: true,
  objet: true,
  correspondant: true,
  numeroOrigine: true,
  dateCourrier: true,
  observations: true,
  statut: true,
  motifAnnulation: true,
  annuleLe: true,
  enregistreParId: true,
  version: true,
  createdAt: true,
} satisfies Prisma.CourrierSelect;

type LigneCourrier = Prisma.CourrierGetPayload<{ select: typeof COURRIER_SELECT }>;

/**
 * Transactions du registre : l'attribution du numéro verrouille la ligne du
 * compteur jusqu'au commit, et des enregistrements simultanés s'attendent.
 * Mêmes délais que les autres pièces numérotées (B-06), plus larges que les
 * 2 s par défaut de Prisma pour obtenir une connexion (réseau lent, charge).
 */
const OPTIONS_TX = { timeout: 10_000, maxWait: 5_000 };

const MESSAGE_INTROUVABLE = 'Courrier introuvable';
const MESSAGE_VERSION = 'Le courrier a été modifié entre-temps : relire puis recommencer';

/** Date AAAA-MM-JJ → minuit UTC (colonne `date`, Conakry à UTC+0). */
function versDate(valeur: string): Date {
  return new Date(`${valeur}T00:00:00.000Z`);
}

function versTexteDate(date: Date | null): string | null {
  return date ? date.toISOString().slice(0, 10) : null;
}

/**
 * Registres du Secrétariat central (chantier C-01) : courrier arrivé,
 * courrier départ, actes de la Direction générale.
 *
 * - **numéro contrôlé** : attribué par `NumerotationService` dans la
 *   transaction de l'enregistrement, jamais saisi ; séquence propre à chaque
 *   registre, remise à 1 en janvier ; une transaction annulée ne consomme
 *   aucun numéro ;
 * - **aucune suppression** : une erreur se corrige (motif obligatoire,
 *   valeurs avant / après conservées) ou s'annule (motif ; le numéro reste
 *   attribué et n'est jamais réutilisé) ;
 * - **scans** : fichiers déposés par la route commune (B-04), rattachés au
 *   courrier ; leur lecture suit les droits de lecture du registre.
 */
@Injectable()
export class CourrierService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly numerotation: NumerotationService,
    private readonly storage: StorageService,
    @Inject(CONFIG_COURRIER) private readonly config: ConfigCourrier,
  ) {}

  onModuleInit(): void {
    // Lecture d'un scan : rôles de lecture du registre, ou destinataire
    // d'une diffusion de l'acte (C-02).
    this.storage.enregistrerRegleAcces('Courrier', async (utilisateur, fichier) => {
      if (!fichier.entityId) return false;
      // Le rattachement se vérifie ici : entity/entityId ne prouvent rien seuls.
      const piece = await this.prisma.pieceCourrier.findUnique({
        where: { fichierId: fichier.id },
        select: { courrierId: true },
      });
      if (piece?.courrierId !== fichier.entityId) return false;
      return this.peutLire(utilisateur) || this.estDestinataire(piece.courrierId, utilisateur.id);
    });
  }

  rolesEcriture(): readonly string[] {
    return this.config.rolesEcriture;
  }

  rolesLecture(): readonly string[] {
    return [...new Set([...this.config.rolesEcriture, ...this.config.rolesLecture])];
  }

  rubriques(): { rubriques: string[] } {
    return { rubriques: [...this.config.rubriques] };
  }

  /** Vrai si l'utilisateur a reçu au moins une diffusion de ce courrier (C-02). */
  async estDestinataire(courrierId: string, utilisateurId: string): Promise<boolean> {
    const reception = await this.prisma.notification.findFirst({
      where: {
        destinataireId: utilisateurId,
        diffusionId: { not: null },
        diffusion: { entity: 'Courrier', entityId: courrierId },
      },
      select: { id: true },
    });
    return reception !== null;
  }

  private peutLire(user: Pick<AuthenticatedUser, 'roles'>): boolean {
    const roles = this.rolesLecture();
    return user.roles.some((role) => roles.includes(role));
  }

  // ── Enregistrement ───────────────────────────────────────────────────────

  async creer(dto: CreerCourrierDto, user: Appelant): Promise<CourrierResponseDto> {
    this.verifierRubrique(dto.rubrique);
    this.verifierChamps(dto.registre, {
      correspondant: dto.correspondant ?? null,
      numeroOrigine: dto.numeroOrigine ?? null,
    });
    this.verifierDate(dto.dateCourrier);

    const cree = await this.prisma.$transaction(
      (tx) =>
        this.inserer(
          tx,
          {
            registre: dto.registre,
            rubrique: dto.rubrique,
            objet: dto.objet,
            correspondant: dto.correspondant ?? null,
            numeroOrigine: dto.numeroOrigine ?? null,
            dateCourrier: dto.dateCourrier ? versDate(dto.dateCourrier) : null,
            observations: dto.observations ?? null,
          },
          user.id,
        ),
      OPTIONS_TX,
    );
    return this.versDto(cree);
  }

  /**
   * Enregistre au registre des actes un acte signé (projets d'actes, C-03),
   * dans la transaction de la signature : sans registre de numérotation actif,
   * la signature échoue (409) et aucun numéro n'est consommé. La rubrique a été
   * contrôlée à la rédaction ; elle n'est pas recontrôlée ici, pour qu'un acte
   * signé reste enregistrable si la liste des rubriques a changé entre-temps.
   */
  async enregistrerActeSigne(
    tx: Prisma.TransactionClient,
    acte: { rubrique: string; objet: string; dateCourrier: Date; observations: string },
    signataireId: string,
  ): Promise<{ id: string; numero: string }> {
    const cree = await this.inserer(
      tx,
      { registre: RegistreCourrier.ACTE, correspondant: null, numeroOrigine: null, ...acte },
      signataireId,
    );
    return { id: cree.id, numero: cree.numero };
  }

  private async inserer(
    tx: Prisma.TransactionClient,
    donnees: {
      registre: RegistreCourrier;
      rubrique: string;
      objet: string;
      correspondant: string | null;
      numeroOrigine: string | null;
      dateCourrier: Date | null;
      observations: string | null;
    },
    auteurId: string,
  ): Promise<LigneCourrier> {
    const codeRegistre = REGISTRES_NUMEROTATION_COURRIER[donnees.registre];
    const registre = await tx.registreNumerotation.findUnique({
      where: { code: codeRegistre },
      select: { actif: true },
    });
    if (!registre?.actif) {
      throw new ConflictException(
        `Le registre de numérotation ${codeRegistre} n'existe pas ou est inactif : ` +
          "l'administrateur doit le créer ou le réactiver (Administration, Registres) avant tout enregistrement.",
      );
    }
    const numero = await this.numerotation.attribuer(tx, codeRegistre, new Date());
    const courrier = await tx.courrier.create({
      data: {
        ...donnees,
        registreNumerotationId: numero.registreId,
        annee: numero.annee,
        sequence: numero.sequence,
        numero: numero.numero,
        enregistreParId: auteurId,
      },
      select: COURRIER_SELECT,
    });
    await this.audit.record(tx, {
      action: 'CREATE',
      entity: 'Courrier',
      entityId: courrier.id,
      actorId: auteurId,
      details: { registre: courrier.registre, numero: courrier.numero, rubrique: courrier.rubrique },
    });
    return courrier;
  }

  /** Rubrique parmi la liste configurée (`COURRIER_RUBRIQUES`), sinon 400. */
  verifierRubrique(rubrique: string): void {
    if (!this.config.rubriques.includes(rubrique)) {
      throw new BadRequestException(
        `Rubrique inconnue. Rubriques possibles : ${this.config.rubriques.join(', ')}`,
      );
    }
  }

  // ── Lecture ──────────────────────────────────────────────────────────────

  async lister(query: ListCourriersQueryDto): Promise<PaginatedCourriersResponseDto> {
    const where: Prisma.CourrierWhereInput = {
      ...(query.registre ? { registre: query.registre } : {}),
      ...(query.annee ? { annee: query.annee } : {}),
      ...(query.rubrique ? { rubrique: query.rubrique } : {}),
      ...(query.statut ? { statut: query.statut } : {}),
      ...(query.q
        ? {
            OR: (['numero', 'objet', 'correspondant', 'numeroOrigine'] as const).map((champ) => ({
              [champ]: { contains: query.q, mode: 'insensitive' as const },
            })),
          }
        : {}),
    };
    const { page, limit } = query;
    const [lignes, total] = await Promise.all([
      this.prisma.courrier.findMany({
        where,
        select: COURRIER_SELECT,
        orderBy: [{ createdAt: 'desc' }, { sequence: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.courrier.count({ where }),
    ]);
    return {
      data: lignes.map((l) => this.versDto(l)),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  async detail(id: string): Promise<CourrierDetailDto> {
    const courrier = await this.prisma.courrier.findUnique({
      where: { id },
      select: {
        ...COURRIER_SELECT,
        pieces: {
          select: {
            ajouteParId: true,
            createdAt: true,
            fichier: { select: { id: true, nomOriginal: true, typeMime: true, taille: true, sha256: true } },
          },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        },
        corrections: {
          select: { id: true, auteurId: true, motif: true, avant: true, apres: true, createdAt: true },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        },
      },
    });
    if (!courrier) throw new NotFoundException(MESSAGE_INTROUVABLE);
    const { pieces, corrections, ...ligne } = courrier;
    return {
      ...this.versDto(ligne),
      pieces: pieces.map((p) => this.versPiece(p)),
      corrections: corrections.map((c) => ({
        ...c,
        avant: c.avant as Record<string, unknown>,
        apres: c.apres as Record<string, unknown>,
      })),
    };
  }

  // ── Correction et annulation ─────────────────────────────────────────────

  async corriger(id: string, dto: CorrigerCourrierDto, user: Appelant): Promise<CourrierDetailDto> {
    if (dto.rubrique !== undefined) this.verifierRubrique(dto.rubrique);
    this.verifierDate(dto.dateCourrier ?? undefined);

    await this.prisma.$transaction(async (tx) => {
      const actuel = await this.chargerModifiable(tx, id, dto.version);
      const avant: Record<string, unknown> = {};
      const apres: Record<string, unknown> = {};
      const data: Prisma.CourrierUncheckedUpdateManyInput = {};
      for (const champ of CHAMPS_CORRIGEABLES) {
        const demande = dto[champ];
        if (demande === undefined) continue;
        const ancien = champ === 'dateCourrier' ? versTexteDate(actuel.dateCourrier) : actuel[champ];
        if (demande === ancien) continue;
        avant[champ] = ancien;
        apres[champ] = demande;
        this.affecter(data, champ, demande);
      }
      const champs = Object.keys(apres);
      if (champs.length === 0) {
        throw new BadRequestException('Aucune modification par rapport à l’enregistrement actuel');
      }
      this.verifierChamps(actuel.registre, {
        correspondant: champs.includes('correspondant') ? (dto.correspondant ?? null) : actuel.correspondant,
        numeroOrigine: champs.includes('numeroOrigine') ? (dto.numeroOrigine ?? null) : actuel.numeroOrigine,
      });

      await this.mettreAJour(tx, id, dto.version, data);
      const correction = await tx.correctionCourrier.create({
        data: {
          courrierId: id,
          auteurId: user.id,
          motif: dto.motif,
          avant: avant as Prisma.InputJsonObject,
          apres: apres as Prisma.InputJsonObject,
        },
        select: { id: true },
      });
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'Courrier',
        entityId: id,
        actorId: user.id,
        details: { operation: 'correction', correctionId: correction.id, champs },
      });
    }, OPTIONS_TX);
    return this.detail(id);
  }

  async annuler(id: string, dto: AnnulerCourrierDto, user: Appelant): Promise<CourrierResponseDto> {
    const annule = await this.prisma.$transaction(async (tx) => {
      await this.chargerModifiable(tx, id, dto.version);
      await this.mettreAJour(tx, id, dto.version, {
        statut: StatutCourrier.ANNULE,
        motifAnnulation: dto.motif,
        annuleLe: new Date(),
        annuleParId: user.id,
      });
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'Courrier',
        entityId: id,
        actorId: user.id,
        details: { operation: 'annulation', statut: StatutCourrier.ANNULE },
      });
      return tx.courrier.findUniqueOrThrow({ where: { id }, select: COURRIER_SELECT });
    }, OPTIONS_TX);
    return this.versDto(annule);
  }

  // ── Pièces ───────────────────────────────────────────────────────────────

  /**
   * Rattache un scan déposé par la route commune (`POST /fichiers`, B-04).
   * Le fichier doit avoir été déposé par l'appelant pour ce courrier
   * (`entity=Courrier`, `entityId` = identifiant du courrier) et n'être
   * rattaché à aucun autre. Aucun retrait : une pièce erronée reste visible.
   */
  async ajouterPiece(id: string, dto: AjouterPieceCourrierDto, user: Appelant): Promise<PieceCourrierDto> {
    const piece = await this.prisma.$transaction(async (tx) => {
      const courrier = await tx.courrier.findUnique({ where: { id }, select: { statut: true } });
      if (!courrier) throw new NotFoundException(MESSAGE_INTROUVABLE);
      if (courrier.statut === StatutCourrier.ANNULE) {
        throw new ConflictException('Courrier annulé : aucune pièce ne peut plus y être jointe');
      }
      const fichier = await tx.fichierStocke.findUnique({
        where: { id: dto.fichierId },
        select: { deposeParId: true, entity: true, entityId: true, pieceCourrier: { select: { id: true } } },
      });
      if (!fichier || fichier.deposeParId !== user.id) {
        throw new NotFoundException('Fichier introuvable parmi vos dépôts');
      }
      if (fichier.entity !== 'Courrier' || fichier.entityId !== id) {
        throw new UnprocessableEntityException(
          'Le fichier doit être déposé pour ce courrier (entity=Courrier, entityId=identifiant du courrier)',
        );
      }
      if (fichier.pieceCourrier) throw new ConflictException('Fichier déjà joint à ce courrier');

      const cree = await tx.pieceCourrier.create({
        data: { courrierId: id, fichierId: dto.fichierId, ajouteParId: user.id },
        select: {
          ajouteParId: true,
          createdAt: true,
          fichier: { select: { id: true, nomOriginal: true, typeMime: true, taille: true, sha256: true } },
        },
      });
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'Courrier',
        entityId: id,
        actorId: user.id,
        details: { operation: 'piece', fichierId: dto.fichierId },
      });
      return cree;
    }, OPTIONS_TX);
    return this.versPiece(piece);
  }

  // ── Outils ───────────────────────────────────────────────────────────────

  /** Correspondant obligatoire à l'arrivée et au départ, absent pour un acte ; numéro d'origine à l'arrivée seulement. */
  private verifierChamps(
    registre: RegistreCourrier,
    champs: { correspondant: string | null; numeroOrigine: string | null },
  ): void {
    if (registre === RegistreCourrier.ACTE && champs.correspondant !== null) {
      throw new BadRequestException('Un acte de la DG n’a pas de correspondant');
    }
    if (registre !== RegistreCourrier.ACTE && champs.correspondant === null) {
      throw new BadRequestException(
        registre === RegistreCourrier.ARRIVEE
          ? 'Expéditeur obligatoire (correspondant)'
          : 'Destinataire obligatoire (correspondant)',
      );
    }
    if (registre !== RegistreCourrier.ARRIVEE && champs.numeroOrigine !== null) {
      throw new BadRequestException('Le numéro d’origine ne concerne que le courrier arrivé');
    }
  }

  private verifierDate(dateCourrier: string | undefined): void {
    if (dateCourrier !== undefined && dateCourrier > new Date().toISOString().slice(0, 10)) {
      throw new BadRequestException('La date du courrier ne peut pas être dans le futur');
    }
  }

  private affecter(
    data: Prisma.CourrierUncheckedUpdateManyInput,
    champ: ChampCorrigeable,
    valeur: string | null,
  ): void {
    if (champ === 'dateCourrier') data.dateCourrier = valeur === null ? null : versDate(valeur);
    else if (champ === 'rubrique' || champ === 'objet') data[champ] = valeur as string;
    else data[champ] = valeur;
  }

  private async chargerModifiable(
    tx: Prisma.TransactionClient,
    id: string,
    version: number,
  ): Promise<LigneCourrier> {
    const courrier = await tx.courrier.findUnique({ where: { id }, select: COURRIER_SELECT });
    if (!courrier) throw new NotFoundException(MESSAGE_INTROUVABLE);
    if (courrier.statut === StatutCourrier.ANNULE) {
      throw new ConflictException('Courrier annulé : il ne peut plus être modifié');
    }
    if (courrier.version !== version) throw new ConflictException(MESSAGE_VERSION);
    return courrier;
  }

  /** Mise à jour conditionnée à la version lue : une écriture concurrente fait échouer la seconde. */
  private async mettreAJour(
    tx: Prisma.TransactionClient,
    id: string,
    version: number,
    data: Prisma.CourrierUncheckedUpdateManyInput,
  ): Promise<void> {
    const { count } = await tx.courrier.updateMany({
      where: { id, version, statut: StatutCourrier.ENREGISTRE },
      data: { ...data, version: { increment: 1 } },
    });
    if (count !== 1) throw new ConflictException(MESSAGE_VERSION);
  }

  private versDto(l: LigneCourrier): CourrierResponseDto {
    return { ...l, dateCourrier: versTexteDate(l.dateCourrier) };
  }

  private versPiece(p: {
    ajouteParId: string;
    createdAt: Date;
    fichier: { id: string; nomOriginal: string; typeMime: string; taille: number; sha256: string };
  }): PieceCourrierDto {
    const { id: fichierId, ...fichier } = p.fichier;
    return { fichierId, ...fichier, ajouteParId: p.ajouteParId, ajouteLe: p.createdAt };
  }
}
