import type { JobsOptions } from 'bullmq';

/**
 * Contrat de la file `notifications-email`, partagé avec le relais d'outbox
 * de l'API (chantier B-05a) :
 * - nom de la file : `notifications-email` ;
 * - `jobId` = id de l'`OutboxEvent` (un événement relayé deux fois ne crée
 *   qu'un seul job) ;
 * - données : `{ eventId, eventType, aggregateId, payload }`, où `payload` =
 *   `{ destinataires: string[] (1 à 50), sujet, texte, html? }` ;
 * - options : `OPTIONS_JOB_NOTIFICATIONS_EMAIL` ci-dessous. Le réessai est
 *   une option du job, fixée par le producteur : le worker ne peut pas
 *   l'imposer, il se contente de ne jamais dépasser `MAX_TENTATIVES_EMAIL`.
 */
export const NOTIFICATIONS_EMAIL_QUEUE_NAME = 'notifications-email';

/** 3 tentatives au total (la première et deux réessais). */
export const MAX_TENTATIVES_EMAIL = 3;

/**
 * Délai de base du backoff exponentiel : 30 s puis 60 s entre les tentatives,
 * assez long pour laisser passer une coupure réseau courte.
 */
export const DELAI_BACKOFF_EMAIL_MS = 30_000;

export const OPTIONS_JOB_NOTIFICATIONS_EMAIL = {
  attempts: MAX_TENTATIVES_EMAIL,
  backoff: { type: 'exponential', delay: DELAI_BACKOFF_EMAIL_MS },
  // Les jobs terminés ne gardent que l'identifiant et le résultat (nombres) ;
  // on en limite tout de même la rétention dans Redis.
  removeOnComplete: { age: 7 * 24 * 3600, count: 1000 },
  removeOnFail: { age: 30 * 24 * 3600 },
} as const satisfies JobsOptions;

export const LIMITES_PAYLOAD_EMAIL = {
  destinatairesMin: 1,
  destinatairesMax: 50,
  sujetMax: 255,
  texteMax: 100_000,
  htmlMax: 500_000,
  identifiantMax: 200,
} as const;
