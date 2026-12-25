import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';

export const ENTETE_REQUETE = 'X-Request-Id';

/** Contexte suivi par Node à travers toutes les étapes asynchrones d'une requête. */
export interface ContexteRequete {
  id: string;
}

const contexte = new AsyncLocalStorage<ContexteRequete>();

export function dansRequete<T>(requete: ContexteRequete, action: () => T): T {
  return contexte.run(requete, action);
}

/** Identifiant de la requête en cours, absent hors requête (relais, démarrage). */
export function requeteEnCours(): string | undefined {
  return contexte.getStore()?.id;
}

/**
 * Reprend l'identifiant posé par un proxy ou un client, pour suivre une même
 * requête d'un service à l'autre. Une forme inattendue est remplacée : la
 * valeur est recopiée dans les journaux et dans la réponse.
 */
export function identifiantRequete(recu: unknown): string {
  return typeof recu === 'string' && /^[A-Za-z0-9._-]{8,64}$/.test(recu) ? recu : randomUUID();
}
