/**
 * Rôle autorisé à consulter et relancer les événements d'outbox (B-05a).
 *
 * `ADMIN` uniquement : le suivi du relais est une tâche d'exploitation
 * technique, sans lien avec un domaine métier.
 */
export const ROLE_ADMIN_OUTBOX = 'ADMIN';
