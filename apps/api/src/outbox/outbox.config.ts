/**
 * Configuration du relais d'outbox et de la connexion Redis (chantier B-05a).
 *
 * Même organisation que `storage/storage.config.ts` :
 * - `lireConfigOutbox` / `lireConfigRedis` construisent la configuration
 *   d'exécution (appelées par `config/configuration.ts`), avec des valeurs de
 *   repli ;
 * - `listerAnomaliesConfigOutbox` refuse au démarrage une valeur mal saisie
 *   (appelée par `config/env.validation.ts`), dans TOUS les environnements :
 *   une valeur invalide n'est jamais remplacée en silence par la valeur par
 *   défaut.
 *
 * Le relais est désactivé par défaut (`OUTBOX_RELAIS_ACTIF=false`) : l'API
 * démarre alors sans Redis, ce qui suffit au développement. Les événements
 * restent écrits dans `OutboxEvent` et seront relayés dès l'activation.
 *
 * Aucun message d'anomalie ne contient la valeur d'une variable.
 */

/** Intervalle par défaut entre deux cycles du relais : 5 secondes. */
export const OUTBOX_INTERVALLE_MS_DEFAUT = 5_000;
const INTERVALLE_MS_MIN = 500;
const INTERVALLE_MS_MAX = 3_600_000;

/** Nombre maximal d'événements réservés par cycle. */
export const OUTBOX_TAILLE_LOT_DEFAUT = 50;
const TAILLE_LOT_MIN = 1;
const TAILLE_LOT_MAX = 500;

/**
 * Nombre maximal de tentatives de publication avant `FAILED`. Avec le délai
 * croissant du relais (30 s, puis doublé à chaque échec, plafonné à 30 min),
 * 8 tentatives couvrent environ une heure d'indisponibilité de Redis.
 */
export const OUTBOX_TENTATIVES_MAX_DEFAUT = 8;
const TENTATIVES_MAX_MIN = 1;
const TENTATIVES_MAX_MAX = 50;

/**
 * Délai au-delà duquel un événement resté en `PROCESSING` est considéré comme
 * abandonné (arrêt brutal du relais pendant la publication) : 5 minutes. Il
 * doit rester nettement supérieur à la durée d'un cycle, d'où le minimum.
 */
export const OUTBOX_DELAI_REPRISE_MS_DEFAUT = 300_000;
const DELAI_REPRISE_MS_MIN = 30_000;
const DELAI_REPRISE_MS_MAX = 86_400_000;

export const REDIS_HOST_DEFAUT = 'localhost';
export const REDIS_PORT_DEFAUT = 6379;

/**
 * Délai d'expiration de la connexion à Redis et de chaque commande, en
 * millisecondes. Redis est hébergé à côté de l'API : 5 secondes suffisent
 * largement, et aucune publication ne doit bloquer un cycle du relais
 * indéfiniment (`.claude/CLAUDE.md`, contraintes réseau).
 */
export const REDIS_DELAI_EXPIRATION_MS = 5_000;

const PREFIXE_VALEUR_EXEMPLE = 'CHANGE_ME';

/** Jetons d'injection Nest des deux configurations (outbox.module.ts). */
export const CONFIG_OUTBOX = Symbol('CONFIG_OUTBOX');
export const CONFIG_REDIS = Symbol('CONFIG_REDIS');

export interface ConfigRedis {
  host: string;
  port: number;
  /** Secret : jamais journalisé, jamais écrit dans `lastError`. */
  password?: string;
  /** Connexion chiffrée, certificat vérifié (Redis géré joint par Internet). */
  tls?: boolean;
}

export interface ConfigOutbox {
  relaisActif: boolean;
  intervalleMs: number;
  tailleLot: number;
  tentativesMax: number;
  delaiRepriseMs: number;
  /**
   * Adresse de santé du worker, appelée après une publication pour le réveiller
   * quand son hébergeur l'endort faute de visites. Absente : aucun appel.
   */
  reveilWorkerUrl?: string;
}

function lire(env: Record<string, unknown>, cle: string): string {
  const valeur = env[cle];
  return typeof valeur === 'string' ? valeur.trim() : '';
}

/** Entier strictement décimal, sinon `null` (« 10e6 », « 12abc » refusés). */
function lireEntier(env: Record<string, unknown>, cle: string): number | null {
  const valeur = lire(env, cle);
  if (!/^\d+$/.test(valeur)) return null;
  const nombre = Number(valeur);
  return Number.isSafeInteger(nombre) ? nombre : null;
}

function borne(valeur: number | null, min: number, max: number, defaut: number): number {
  return valeur !== null && valeur >= min && valeur <= max ? valeur : defaut;
}

/** URL http(s) sans identifiants, sinon `null`. */
function lireUrl(env: Record<string, unknown>, cle: string): string | null {
  const url = URL.parse(lire(env, cle));
  if (!url || !['http:', 'https:'].includes(url.protocol)) return null;
  return url.username || url.password ? null : url.href;
}

export function lireConfigOutbox(env: Record<string, unknown>): ConfigOutbox {
  const reveilWorkerUrl = lireUrl(env, 'OUTBOX_REVEIL_WORKER_URL');
  return {
    relaisActif: lire(env, 'OUTBOX_RELAIS_ACTIF').toLowerCase() === 'true',
    intervalleMs: borne(
      lireEntier(env, 'OUTBOX_INTERVALLE_MS'),
      INTERVALLE_MS_MIN,
      INTERVALLE_MS_MAX,
      OUTBOX_INTERVALLE_MS_DEFAUT,
    ),
    tailleLot: borne(
      lireEntier(env, 'OUTBOX_TAILLE_LOT'),
      TAILLE_LOT_MIN,
      TAILLE_LOT_MAX,
      OUTBOX_TAILLE_LOT_DEFAUT,
    ),
    tentativesMax: borne(
      lireEntier(env, 'OUTBOX_TENTATIVES_MAX'),
      TENTATIVES_MAX_MIN,
      TENTATIVES_MAX_MAX,
      OUTBOX_TENTATIVES_MAX_DEFAUT,
    ),
    delaiRepriseMs: borne(
      lireEntier(env, 'OUTBOX_DELAI_REPRISE_MS'),
      DELAI_REPRISE_MS_MIN,
      DELAI_REPRISE_MS_MAX,
      OUTBOX_DELAI_REPRISE_MS_DEFAUT,
    ),
    ...(reveilWorkerUrl !== null && { reveilWorkerUrl }),
  };
}

export function lireConfigRedis(env: Record<string, unknown>): ConfigRedis {
  const password = lire(env, 'REDIS_PASSWORD');
  return {
    host: lire(env, 'REDIS_HOST') || REDIS_HOST_DEFAUT,
    port: borne(lireEntier(env, 'REDIS_PORT'), 1, 65_535, REDIS_PORT_DEFAUT),
    ...(password !== '' && { password }),
    ...(lire(env, 'REDIS_TLS').toLowerCase() === 'true' && { tls: true }),
  };
}

function controlerBooleen(env: Record<string, unknown>, cle: string, anomalies: string[]): void {
  if (!['', 'true', 'false'].includes(lire(env, cle).toLowerCase())) {
    anomalies.push(`${cle} : true ou false attendu`);
  }
}

function controlerEntier(
  env: Record<string, unknown>,
  cle: string,
  min: number,
  max: number,
  anomalies: string[],
): void {
  if (lire(env, cle) === '') return;
  const valeur = lireEntier(env, cle);
  if (valeur === null || valeur < min || valeur > max) {
    anomalies.push(`${cle} : entier attendu entre ${min} et ${max}`);
  }
}

/**
 * Anomalies bloquantes de la configuration du relais et de Redis (une entrée
 * par problème, sans valeur). Liste vide si la configuration est utilisable.
 */
export function listerAnomaliesConfigOutbox(env: Record<string, unknown>): string[] {
  const anomalies: string[] = [];

  controlerBooleen(env, 'OUTBOX_RELAIS_ACTIF', anomalies);

  controlerEntier(env, 'OUTBOX_INTERVALLE_MS', INTERVALLE_MS_MIN, INTERVALLE_MS_MAX, anomalies);
  controlerEntier(env, 'OUTBOX_TAILLE_LOT', TAILLE_LOT_MIN, TAILLE_LOT_MAX, anomalies);
  controlerEntier(env, 'OUTBOX_TENTATIVES_MAX', TENTATIVES_MAX_MIN, TENTATIVES_MAX_MAX, anomalies);
  controlerEntier(
    env,
    'OUTBOX_DELAI_REPRISE_MS',
    DELAI_REPRISE_MS_MIN,
    DELAI_REPRISE_MS_MAX,
    anomalies,
  );
  if (lire(env, 'OUTBOX_REVEIL_WORKER_URL') !== '' && lireUrl(env, 'OUTBOX_REVEIL_WORKER_URL') === null) {
    anomalies.push('OUTBOX_REVEIL_WORKER_URL : URL http(s) sans identifiants attendue');
  }
  controlerEntier(env, 'REDIS_PORT', 1, 65_535, anomalies);
  controlerBooleen(env, 'REDIS_TLS', anomalies);

  if (
    env.NODE_ENV === 'production' &&
    lire(env, 'REDIS_PASSWORD').toUpperCase().startsWith(PREFIXE_VALEUR_EXEMPLE)
  ) {
    anomalies.push("REDIS_PASSWORD : valeur d'exemple non remplacée");
  }

  return anomalies;
}
