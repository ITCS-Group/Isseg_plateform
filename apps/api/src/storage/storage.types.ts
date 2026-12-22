import type { AuthenticatedUser } from '../auth/interfaces/auth.interfaces';

/**
 * Fichier reçu par l'intercepteur multipart (stockage en mémoire de multer).
 * Seuls les champs utilisés sont déclarés : `@types/multer` n'est pas une
 * dépendance du projet.
 */
export interface FichierRecu {
  /** Nom déclaré par le client : jamais utilisé tel quel. */
  originalname: string;
  /** Type déclaré par le client : confronté à la signature binaire. */
  mimetype: string;
  size: number;
  buffer: Buffer;
}

/** Ce qu'une règle d'accès sait d'un fichier (jamais la clé de stockage). */
export interface FichierPourAcces {
  id: string;
  deposeParId: string;
  entity: string;
  entityId: string | null;
}

/**
 * Règle d'accès d'un module métier à « ses » fichiers.
 *
 * Point d'extension : un module (ex. Scolarité pour les pièces d'un dossier)
 * enregistre une règle pour son type d'entité via
 * `StorageService.enregistrerRegleAcces`, typiquement dans `onModuleInit`.
 * La règle doit vérifier le rattachement de son côté (le fichier figure bien
 * parmi les pièces de l'objet) : `entity`/`entityId` sont fournis par le
 * déposant et ne prouvent rien à eux seuls.
 */
export type RegleAccesFichier = (
  utilisateur: AuthenticatedUser,
  fichier: FichierPourAcces,
) => boolean | Promise<boolean>;
