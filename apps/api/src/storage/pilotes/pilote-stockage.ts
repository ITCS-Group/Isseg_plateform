import type { Readable } from 'node:stream';
import type { NomPiloteStockage } from '../storage.config';

/** Jeton d'injection du pilote de stockage choisi par STORAGE_DRIVER. */
export const PILOTE_STOCKAGE = Symbol('PILOTE_STOCKAGE');

/** Jeton d'injection de la configuration du stockage (`ConfigStockage`). */
export const CONFIG_STOCKAGE = Symbol('CONFIG_STOCKAGE');

/** Accès au contenu d'un fichier, selon ce que le pilote sait fournir. */
export type AccesContenu =
  /** Flux lu par l'API et transmis au client (pilote local). */
  | { mode: 'flux'; flux: Readable }
  /** URL signée de courte durée vers laquelle rediriger le client (Supabase). */
  | { mode: 'redirection'; url: string };

export interface OptionsOuverture {
  /** Nom proposé au téléchargement (déjà assaini). */
  nomTelechargement: string;
}

/**
 * Pilote de stockage : il range des octets sous une clé, rien de plus. Les
 * contrôles (taille, type, signature), l'empreinte, les droits d'accès et
 * l'audit relèvent de `StorageService`, communs à tous les pilotes.
 */
export interface PiloteStockage {
  readonly nom: NomPiloteStockage;
  /** Écrit un nouveau contenu ; échoue si la clé existe déjà. */
  ecrire(cle: string, contenu: Buffer, typeMime: string): Promise<void>;
  /** Supprime un contenu ; sans effet s'il n'existe pas. Réservé à l'annulation d'un dépôt. */
  supprimer(cle: string): Promise<void>;
  /** Donne accès au contenu ; lève `ContenuIntrouvableError` s'il n'existe pas. */
  ouvrir(cle: string, options: OptionsOuverture): Promise<AccesContenu>;
}

/** Le contenu attendu sous une clé n'existe pas chez le pilote. */
export class ContenuIntrouvableError extends Error {
  constructor(cle: string) {
    super(`Contenu introuvable pour la clé ${cle}`);
    this.name = 'ContenuIntrouvableError';
  }
}

/**
 * Forme d'une clé générée par `StorageService` : « AAAA/MM/<uuid>.<ext> ».
 * Les pilotes la revérifient avant tout accès (défense en profondeur) : même
 * si une clé arbitraire leur parvenait, aucun « .. », chemin absolu ou
 * caractère spécial ne passerait.
 */
const CLE_VALIDE =
  /^\d{4}\/\d{2}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.[a-z0-9]{1,5}$/;

export function verifierCle(cle: string): void {
  if (!CLE_VALIDE.test(cle)) {
    throw new Error('Clé de stockage invalide');
  }
}
