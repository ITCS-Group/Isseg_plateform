import 'dotenv/config';
import type { ConnectionOptions } from 'bullmq';
import { lire, lireBooleen, lireEntier } from './lecture-env';

/**
 * Connexion du worker à Redis, commune à tous ses consommateurs.
 *
 * Mêmes variables et mêmes règles que le relais d'outbox de l'API
 * (`apps/api/src/outbox/outbox.config.ts`) : les deux doivent joindre la même
 * instance, sinon les événements publiés ne sont jamais traités.
 *
 * - REDIS_HOST     : défaut localhost.
 * - REDIS_PORT     : 1 à 65535 (défaut 6379).
 * - REDIS_PASSWORD : facultatif ; une valeur d'exemple (CHANGE_ME…) est
 *                    refusée en production.
 * - REDIS_TLS      : true pour une connexion chiffrée, certificat vérifié
 *                    (Redis géré joint par Internet) ; défaut false.
 *
 * Propre au worker :
 * - REDIS_ATTENTE_REPOS_S : durée de l'attente bloquante d'une file vide.
 */

export const REDIS_HOST_DEFAUT = 'localhost';
export const REDIS_PORT_DEFAUT = 6379;
/** Délai d'établissement de la connexion ; ioredis réessaie ensuite seul. */
export const REDIS_DELAI_CONNEXION_MS = 10_000;

/**
 * Attente bloquante par défaut d'une file vide, en secondes (valeur de BullMQ).
 * L'allonger réduit les commandes envoyées au repos, facturées par certains
 * Redis gérés ; un nouveau job réveille toujours la file immédiatement.
 */
export const REDIS_ATTENTE_REPOS_S_DEFAUT = 5;

export class ConfigRedisInvalideError extends Error {
  constructor(public readonly problemes: string[]) {
    super(
      `Configuration Redis invalide : ${problemes.join(' ; ')}. ` +
        'Voir la section « Redis » de .env.example.',
    );
    this.name = 'ConfigRedisInvalideError';
  }
}

export function lireConnexionRedis(
  env: NodeJS.ProcessEnv,
  problemes: string[],
) {
  const password = lire(env, 'REDIS_PASSWORD');
  if (
    password !== undefined &&
    lire(env, 'NODE_ENV') === 'production' &&
    /^change_me/i.test(password)
  ) {
    problemes.push("REDIS_PASSWORD garde sa valeur d'exemple (CHANGE_ME…)");
  }
  const tls = lireBooleen(env, 'REDIS_TLS', false, problemes);
  // Pas de `commandTimeout` : un consommateur BullMQ attend ses jobs par une
  // commande bloquante, qu'un tel délai interromprait en permanence.
  return {
    host: lire(env, 'REDIS_HOST') ?? REDIS_HOST_DEFAUT,
    port: lireEntier(
      env,
      'REDIS_PORT',
      REDIS_PORT_DEFAUT,
      1,
      65_535,
      problemes,
    ),
    ...(password !== undefined ? { password } : {}),
    ...(tls ? { tls: {} } : {}),
    connectTimeout: REDIS_DELAI_CONNEXION_MS,
  } satisfies ConnectionOptions;
}

export function lireAttenteRepos(
  env: NodeJS.ProcessEnv,
  problemes: string[],
): number {
  return lireEntier(
    env,
    'REDIS_ATTENTE_REPOS_S',
    REDIS_ATTENTE_REPOS_S_DEFAUT,
    1,
    300,
    problemes,
  );
}

/** Lève `ConfigRedisInvalideError` : appelée au démarrage par `index.ts`. */
export function verifierConfigRedis(
  env: NodeJS.ProcessEnv = process.env,
): void {
  const problemes: string[] = [];
  lireConnexionRedis(env, problemes);
  lireAttenteRepos(env, problemes);
  if (problemes.length > 0) throw new ConfigRedisInvalideError(problemes);
}

/** Options Redis communes à tous les consommateurs BullMQ. */
export const optionsRedisConsommateur: {
  connection: ConnectionOptions;
  drainDelay: number;
} = {
  connection: lireConnexionRedis(process.env, []),
  drainDelay: lireAttenteRepos(process.env, []),
};
