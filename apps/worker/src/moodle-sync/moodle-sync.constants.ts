/**
 * Contrat de la file `moodle-sync`, partagé avec le relais d'outbox de l'API
 * (B-05a, `apps/api/src/outbox/outbox.evenements.ts`) et les événements
 * Moodle (B-10b, `apps/api/src/lms-moodle/moodle-sync.events.ts`) :
 * - nom de la file : `moodle-sync` ;
 * - nom du job : l'`eventType` ; `jobId` : l'id de l'`OutboxEvent` ;
 * - données : `{ eventId, eventType, aggregateId, createdAt, payload }`, où
 *   `payload` est exactement le corps JSON de la route du microservice ;
 * - options : 5 tentatives, backoff exponentiel à partir de 60 s, fixées par
 *   le relais (le worker ne peut pas les imposer, il les applique).
 */
export const MOODLE_SYNC_QUEUE_NAME = 'moodle-sync';

/** Tentatives prévues par le relais (`OPTIONS_FILES_OUTBOX` de l'API). */
export const TENTATIVES_MOODLE_SYNC = 5;

/** Délai initial du backoff exponentiel fixé par le relais : 60 s, 120 s… */
export const DELAI_BACKOFF_MOODLE_SYNC_MS = 60_000;

/**
 * Correspondance type d'événement → route `POST` de services/moodle-service.
 * Un type absent de cette table est refusé (échec définitif du job).
 */
export const ROUTES_MOODLE_SYNC = {
  MOODLE_UTILISATEUR_SYNC: '/sync/utilisateurs',
  MOODLE_CATEGORIE_SYNC: '/sync/categories',
  MOODLE_COURS_SYNC: '/sync/cours',
  MOODLE_INSCRIPTION_SYNC: '/sync/inscriptions',
  MOODLE_DESINSCRIPTION_SYNC: '/sync/desinscriptions',
} as const;

export type TypeEvenementMoodle = keyof typeof ROUTES_MOODLE_SYNC;
export type RouteMoodleService =
  (typeof ROUTES_MOODLE_SYNC)[TypeEvenementMoodle];

export function estTypeEvenementMoodle(
  valeur: unknown,
): valeur is TypeEvenementMoodle {
  return (
    typeof valeur === 'string' &&
    Object.prototype.hasOwnProperty.call(ROUTES_MOODLE_SYNC, valeur)
  );
}

/** En-tête portant le secret partagé avec le microservice. */
export const EN_TETE_SECRET_SERVICE = 'X-Service-Token';
