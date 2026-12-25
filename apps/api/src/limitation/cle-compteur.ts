import { createHash } from 'node:crypto';
import type { NomQuota } from './limitation.config';

/** Clé de compteur : ni IP, ni e-mail, ni identifiant en clair dans Redis. */
export function cleCompteur(quota: NomQuota, sujet: string): string {
  return `${quota}:${createHash('sha256').update(sujet).digest('base64url').slice(0, 27)}`;
}
