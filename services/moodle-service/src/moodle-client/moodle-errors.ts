import { ServiceUnavailableException, UnprocessableEntityException } from '@nestjs/common';

/**
 * Erreurs renvoyées au worker, en deux familles :
 *
 * - TRANSITOIRE → HTTP 503 (`MOODLE_INDISPONIBLE`) : délai dépassé, réseau,
 *   HTTP 5xx, base Moodle momentanément indisponible. Le worker peut
 *   réessayer le même appel plus tard (avec backoff).
 * - DÉFINITIVE → HTTP 422 (`MOODLE_REJET` ou `DEPENDANCE_ABSENTE`) : Moodle
 *   refuse la requête (paramètre invalide, droits insuffisants, jeton
 *   invalide…) ou un objet dont dépend l'opération n'existe pas encore.
 *   Rejouer le même appel à l'identique ne sert à rien.
 *
 * Le microservice ne réessaie jamais lui-même : c'est le rôle du worker.
 * Aucun message ne contient le jeton Moodle ni le secret de service.
 */

export const TAILLE_MAX_MESSAGE = 300;

export class MoodleIndisponibleException extends ServiceUnavailableException {
  constructor(message: string) {
    super({
      statusCode: 503,
      error: 'MOODLE_INDISPONIBLE',
      message,
      reessayable: true,
    });
  }
}

export class MoodleRejetException extends UnprocessableEntityException {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super({
      statusCode: 422,
      error: 'MOODLE_REJET',
      code,
      message,
      reessayable: false,
    });
  }
}

export type DependanceMoodle = 'CATEGORIE' | 'COURS' | 'UTILISATEUR';

/**
 * Un objet dont dépend l'opération est absent de Moodle (ex. catégorie non
 * encore synchronisée). Le worker doit d'abord synchroniser la dépendance
 * indiquée, puis rejouer l'opération.
 */
export class DependanceAbsenteException extends UnprocessableEntityException {
  constructor(
    readonly dependance: DependanceMoodle,
    idnumber: string,
    message: string,
  ) {
    super({
      statusCode: 422,
      error: 'DEPENDANCE_ABSENTE',
      dependance,
      idnumber,
      message,
      reessayable: false,
    });
  }
}

/** Forme d'une exception renvoyée par Moodle, souvent avec un HTTP 200. */
export interface MoodleExceptionPayload {
  exception?: string;
  errorcode?: string;
  message?: string;
}

/** Détecte une réponse d'erreur Moodle (`{ exception, errorcode, message }`). */
export function estExceptionMoodle(data: unknown): data is MoodleExceptionPayload {
  if (data === null || typeof data !== 'object' || Array.isArray(data)) return false;
  const objet = data as Record<string, unknown>;
  if (typeof objet.exception === 'string') return true;
  // Certaines erreurs de protocole n'ont pas de clé `exception` mais un
  // couple `errorcode` + `message`.
  return typeof objet.errorcode === 'string' && typeof objet.message === 'string';
}

/**
 * Exceptions Moodle liées à un incident passager côté serveur (base de
 * données indisponible, site en maintenance) : transitoires malgré leur
 * forme d'exception applicative.
 */
const CODES_TRANSITOIRES = new Set([
  'dmlreadexception',
  'dmlwriteexception',
  'dbconnectionfailed',
  'dmltransactionexception',
  'sitemaintenance',
]);

export function estExceptionMoodleTransitoire(payload: MoodleExceptionPayload): boolean {
  if (payload.exception?.startsWith('dml_')) return true;
  return payload.errorcode !== undefined && CODES_TRANSITOIRES.has(payload.errorcode);
}

/**
 * Nettoie un message destiné aux journaux ou au worker : retire toute
 * occurrence des secrets connus et tronque. Les secrets vides sont ignorés.
 */
export function assainirMessage(message: string, secrets: string[]): string {
  let propre = message;
  for (const secret of secrets) {
    if (secret) propre = propre.split(secret).join('***');
  }
  propre = propre.replace(/wstoken=[^&\s]*/gi, 'wstoken=***');
  return propre.length > TAILLE_MAX_MESSAGE ? `${propre.slice(0, TAILLE_MAX_MESSAGE)}…` : propre;
}
