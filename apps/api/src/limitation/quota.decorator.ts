import { SetMetadata } from '@nestjs/common';

export const QUOTA_KEY = 'quotaRequetes';

/**
 * Quota d'une route. Sans décorateur : `lecture` pour un GET, `ecriture`
 * sinon, comptés par utilisateur.
 *
 * `aucun` est réservé aux routes internes protégées par un secret de service
 * et aux sondes de santé, dont la réponse est en cache.
 */
export type QuotaRoute =
  | 'lecture'
  | 'ecriture'
  | 'sensible'
  | 'verification'
  | 'rafraichissement'
  | 'connexion'
  | 'aucun';

export const QuotaRequetes = (quota: QuotaRoute) => SetMetadata(QUOTA_KEY, quota);
