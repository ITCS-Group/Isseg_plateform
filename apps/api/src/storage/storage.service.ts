import { createHash, randomUUID } from 'node:crypto';
import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  PayloadTooLargeException,
  ServiceUnavailableException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { AuthenticatedUser } from '../auth/interfaces/auth.interfaces';
import { AuditService } from '../common/audit/audit.service';
import type { AuditEntity } from '../common/audit/audit.types';
import { PrismaService } from '../database/prisma/prisma.service';
import { DepotFichierDto } from './dto/depot-fichier.dto';
import { FichierResponseDto } from './dto/fichier.response.dto';
import {
  type AccesContenu,
  CONFIG_STOCKAGE,
  ContenuIntrouvableError,
  PILOTES_DISPONIBLES,
  type PiloteStockage,
  type PilotesDisponibles,
} from './pilotes/pilote-stockage';
import { assainirNomFichier, detecterType, normaliserTypeMime } from './signature-fichier';
import { type ConfigStockage, estNomPiloteStockage } from './storage.config';
import type { ArchiveInterne, FichierRecu, RegleAccesFichier } from './storage.types';

/** Champs renvoyés au client : jamais la clé de stockage. */
const FICHIER_SELECT = {
  id: true,
  nomOriginal: true,
  typeMime: true,
  taille: true,
  sha256: true,
  entity: true,
  entityId: true,
  deposeParId: true,
  createdAt: true,
} satisfies Prisma.FichierStockeSelect;

const MESSAGE_INTROUVABLE = 'Fichier introuvable';

/** Le pilote de STORAGE_DRIVER n'est pas utilisable : aucun dépôt possible. */
export const MESSAGE_DEPOT_NON_CONFIGURE =
  'Stockage de fichiers non configuré : dépôt impossible pour le moment, contacter l’administrateur';

/** Le pilote qui a écrit ce fichier n'est plus configuré. */
export const MESSAGE_LECTURE_NON_CONFIGUREE =
  'Stockage de fichiers non configuré pour ce fichier : contenu inaccessible pour le moment, contacter l’administrateur';

/** Champs internes, jamais renvoyés : emplacement et pilote du contenu. */
type FichierCharge = FichierResponseDto & { cle: string; pilote: string };

@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);
  private readonly reglesAcces = new Map<string, RegleAccesFichier>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    @Inject(PILOTES_DISPONIBLES) private readonly pilotes: PilotesDisponibles,
    @Inject(CONFIG_STOCKAGE) private readonly config: ConfigStockage,
  ) {}

  // ── Point d'extension des droits d'accès ──────────────────────────────────

  /**
   * Accorde l'accès aux fichiers rattachés à `entity` selon la règle d'un
   * module métier (voir `RegleAccesFichier`). Une seule règle par entité :
   * un second enregistrement est une erreur de programmation.
   */
  enregistrerRegleAcces(entity: AuditEntity, regle: RegleAccesFichier): void {
    if (this.reglesAcces.has(entity)) {
      throw new Error(`Règle d'accès aux fichiers déjà enregistrée pour ${entity}`);
    }
    this.reglesAcces.set(entity, regle);
  }

  // ── Dépôt ─────────────────────────────────────────────────────────────────

  /**
   * Contrôle puis stocke un fichier, et enregistre ses métadonnées.
   *
   * Ordre : pilote de dépôt utilisable (sinon 503) → contrôles (taille, type
   * autorisé, signature binaire) → empreinte → écriture chez le pilote →
   * ligne en base (avec le nom du pilote) + audit `CREATE` dans une même
   * transaction. Si la transaction échoue, le contenu déjà écrit est supprimé
   * pour ne pas laisser de fichier orphelin.
   */
  async deposer(
    fichier: FichierRecu | undefined,
    dto: DepotFichierDto,
    utilisateur: AuthenticatedUser,
  ): Promise<FichierResponseDto> {
    if (!fichier?.buffer) {
      throw new BadRequestException('Aucun fichier reçu (champ multipart « fichier »)');
    }
    if ((dto.entity === undefined) !== (dto.entityId === undefined)) {
      throw new BadRequestException('entity et entityId se renseignent ensemble');
    }

    // Pas de repli silencieux sur un autre pilote : le contenu finirait là
    // où l'exploitant ne l'attend pas (et hors de sa sauvegarde).
    const pilote = this.pilotes.get(this.config.pilote);
    if (!pilote) {
      throw new ServiceUnavailableException(MESSAGE_DEPOT_NON_CONFIGURE);
    }

    const contenu = fichier.buffer;
    const typeMime = this.controlerContenu(contenu, fichier.mimetype);
    return this.enregistrer(pilote, contenu, typeMime, {
      nomOriginal: assainirNomFichier(fichier.originalname),
      deposeParId: utilisateur.id,
      entity: dto.entity ?? null,
      entityId: dto.entityId ?? null,
    });
  }

  /**
   * Archive un fichier produit par la plateforme elle-même (document généré,
   * B-06), sans passer par la route de dépôt.
   *
   * Mêmes garanties que `deposer` (pilote courant, taille maximale, signature
   * binaire conforme au type attendu, empreinte, ligne et audit `CREATE` en
   * transaction, contenu supprimé si la transaction échoue), à deux
   * différences près :
   * - le type est imposé par l'appelant et non soumis à
   *   `STORAGE_TYPES_AUTORISES`, qui encadre les dépôts des utilisateurs ;
   * - `dansTransaction` s'exécute dans la même transaction que la ligne du
   *   fichier : l'objet métier qui référence l'archive est mis à jour
   *   atomiquement avec elle, ou rien n'est écrit.
   */
  async archiver<T>(
    contenu: Buffer,
    archive: ArchiveInterne,
    dansTransaction: (tx: Prisma.TransactionClient, fichier: FichierResponseDto) => Promise<T>,
  ): Promise<{ fichier: FichierResponseDto; resultat: T }> {
    const pilote = this.pilotes.get(this.config.pilote);
    if (!pilote) {
      throw new ServiceUnavailableException(MESSAGE_DEPOT_NON_CONFIGURE);
    }
    if (contenu.length === 0) {
      throw new BadRequestException('Fichier vide');
    }
    if (contenu.length > this.config.tailleMaxOctets) {
      throw new PayloadTooLargeException(
        `Fichier trop volumineux (maximum ${this.config.tailleMaxOctets} octets)`,
      );
    }
    const detecte = detecterType(contenu);
    if (!detecte || detecte.typeMime !== archive.typeMime) {
      throw new UnsupportedMediaTypeException(
        'Le contenu du fichier ne correspond pas au type attendu',
      );
    }

    let resultat: T | undefined;
    const fichier = await this.enregistrer(
      pilote,
      contenu,
      detecte,
      {
        nomOriginal: assainirNomFichier(archive.nomOriginal),
        deposeParId: archive.deposeParId,
        entity: archive.entity,
        entityId: archive.entityId,
      },
      async (tx, cree) => {
        resultat = await dansTransaction(tx, cree);
      },
    );
    return { fichier, resultat: resultat as T };
  }

  /**
   * Écrit le contenu chez le pilote, puis la ligne et l'audit `CREATE` (et
   * l'éventuel `apres`) dans une même transaction. Si la transaction échoue,
   * le contenu déjà écrit est supprimé pour ne pas laisser de fichier orphelin.
   */
  private async enregistrer(
    pilote: PiloteStockage,
    contenu: Buffer,
    typeMime: { typeMime: string; extension: string },
    meta: { nomOriginal: string; deposeParId: string; entity: string | null; entityId: string | null },
    apres?: (tx: Prisma.TransactionClient, fichier: FichierResponseDto) => Promise<void>,
  ): Promise<FichierResponseDto> {
    const sha256 = createHash('sha256').update(contenu).digest('hex');
    const cle = this.genererCle(typeMime.extension);

    await pilote.ecrire(cle, contenu, typeMime.typeMime);

    try {
      return await this.prisma.$transaction(async (tx) => {
        const cree = await tx.fichierStocke.create({
          data: {
            cle,
            pilote: pilote.nom,
            nomOriginal: meta.nomOriginal,
            typeMime: typeMime.typeMime,
            taille: contenu.length,
            sha256,
            deposeParId: meta.deposeParId,
            entity: meta.entity,
            entityId: meta.entityId,
          },
          select: FICHIER_SELECT,
        });
        await this.audit.record(tx, {
          action: 'CREATE',
          entity: 'FichierStocke',
          entityId: cree.id,
          actorId: meta.deposeParId,
          details: {
            nomOriginal: meta.nomOriginal,
            typeMime: cree.typeMime,
            taille: cree.taille,
            sha256,
            objetEntity: cree.entity,
            objetEntityId: cree.entityId,
            pilote: pilote.nom,
          },
        });
        if (apres) await apres(tx, cree);
        return cree;
      });
    } catch (erreur) {
      await pilote.supprimer(cle).catch(() => {
        this.logger.error(`Dépôt annulé : contenu orphelin non supprimé (clé ${cle})`);
      });
      throw erreur;
    }
  }

  /**
   * Refuse un contenu vide, trop gros, d'un type non autorisé, ou dont la
   * signature binaire ne correspond pas au type déclaré. Renvoie le type
   * confirmé.
   */
  private controlerContenu(
    contenu: Buffer,
    typeDeclare: string,
  ): { typeMime: string; extension: string } {
    if (contenu.length === 0) {
      throw new BadRequestException('Fichier vide');
    }
    if (contenu.length > this.config.tailleMaxOctets) {
      throw new PayloadTooLargeException(
        `Fichier trop volumineux (maximum ${this.config.tailleMaxOctets} octets)`,
      );
    }

    const declare = normaliserTypeMime(typeDeclare);
    if (!this.config.typesAutorises.includes(declare)) {
      throw new UnsupportedMediaTypeException(
        `Type de fichier non autorisé (acceptés : ${this.config.typesAutorises.join(', ')})`,
      );
    }

    const detecte = detecterType(contenu);
    if (!detecte || detecte.typeMime !== declare) {
      throw new UnsupportedMediaTypeException(
        'Le contenu du fichier ne correspond pas au type déclaré',
      );
    }
    return detecte;
  }

  /** Clé « AAAA/MM/<uuid>.<ext> » : rien ne vient du client. */
  private genererCle(extension: string): string {
    const maintenant = new Date();
    const annee = maintenant.getUTCFullYear();
    const mois = String(maintenant.getUTCMonth() + 1).padStart(2, '0');
    return `${annee}/${mois}/${randomUUID()}.${extension}`;
  }

  // ── Lecture ───────────────────────────────────────────────────────────────

  /** Métadonnées d'un fichier accessible à l'utilisateur, sinon 404. */
  async trouver(id: string, utilisateur: AuthenticatedUser): Promise<FichierResponseDto> {
    const { cle: _cle, pilote: _pilote, ...fichier } = await this.chargerAccessible(
      id,
      utilisateur,
    );
    return fichier;
  }

  /**
   * Accès au contenu (flux ou URL signée) d'un fichier accessible à
   * l'utilisateur, sinon 404. Le contenu est demandé au pilote enregistré
   * sur la ligne, pas au pilote courant : un changement de STORAGE_DRIVER ne
   * coupe pas l'accès aux fichiers déjà déposés. Si ce pilote n'est plus
   * configuré, 503 (la cause est journalisée). Chaque accès est journalisé (`READ`) après
   * l'obtention de l'accès et avant de le rendre : un accès non tracé n'est
   * jamais servi.
   */
  async ouvrirContenu(
    id: string,
    utilisateur: AuthenticatedUser,
  ): Promise<{ fichier: FichierResponseDto; acces: AccesContenu }> {
    const { cle, pilote: nomPilote, ...fichier } = await this.chargerAccessible(id, utilisateur);
    const pilote = this.piloteDuFichier(id, nomPilote);

    let acces: AccesContenu;
    try {
      acces = await pilote.ouvrir(cle, { nomTelechargement: fichier.nomOriginal });
    } catch (erreur) {
      if (erreur instanceof ContenuIntrouvableError) {
        // La ligne existe mais le contenu a disparu : incident d'intégrité
        // (restauration partielle, suppression manuelle) à signaler.
        this.logger.error(`Contenu absent chez le pilote ${pilote.nom} pour le fichier ${id}`);
        throw new NotFoundException(MESSAGE_INTROUVABLE);
      }
      throw erreur;
    }

    try {
      await this.audit.recordConsultation(this.prisma, {
        entity: 'FichierStocke',
        entityId: id,
        actorId: utilisateur.id,
        details: {
          mode: acces.mode,
          pilote: pilote.nom,
          objetEntity: fichier.entity,
          objetEntityId: fichier.entityId,
        },
      });
    } catch (erreur) {
      if (acces.mode === 'flux') acces.flux.destroy();
      throw erreur;
    }

    return { fichier, acces };
  }

  /**
   * Pilote qui a écrit le fichier. Absent : ses variables ont été retirées
   * (ou n'ont jamais été posées sur ce serveur) ; le contenu existe sans
   * doute toujours chez lui, il suffit de les rétablir.
   */
  private piloteDuFichier(id: string, nomPilote: string): PiloteStockage {
    const pilote = estNomPiloteStockage(nomPilote) ? this.pilotes.get(nomPilote) : undefined;
    if (!pilote) {
      this.logger.error(
        `Fichier ${id} écrit par le pilote « ${nomPilote} », non configuré sur ce serveur : ` +
          'contenu inaccessible tant que ses variables ne sont pas rétablies',
      );
      throw new ServiceUnavailableException(MESSAGE_LECTURE_NON_CONFIGUREE);
    }
    return pilote;
  }

  /**
   * Charge un fichier si l'utilisateur y a droit. Un refus répond 404 comme
   * une absence : l'existence d'un fichier d'autrui n'est pas révélée.
   */
  private async chargerAccessible(
    id: string,
    utilisateur: AuthenticatedUser,
  ): Promise<FichierCharge> {
    const fichier = await this.prisma.fichierStocke.findUnique({
      where: { id },
      select: { ...FICHIER_SELECT, cle: true, pilote: true },
    });
    if (!fichier || !(await this.peutAcceder(utilisateur, fichier))) {
      throw new NotFoundException(MESSAGE_INTROUVABLE);
    }
    return fichier;
  }

  private async peutAcceder(
    utilisateur: AuthenticatedUser,
    fichier: FichierCharge,
  ): Promise<boolean> {
    if (fichier.deposeParId === utilisateur.id) return true;
    // Aucun passe-droit implicite, ADMIN compris (plan backend § 0.4) : ces
    // fichiers contiennent des pièces personnelles. Un module qui veut ouvrir
    // ses fichiers à ADMIN le fait explicitement dans sa règle d'accès.
    if (!fichier.entity) return false;

    const regle = this.reglesAcces.get(fichier.entity);
    if (!regle) return false;
    return regle(utilisateur, {
      id: fichier.id,
      deposeParId: fichier.deposeParId,
      entity: fichier.entity,
      entityId: fichier.entityId,
    });
  }
}
