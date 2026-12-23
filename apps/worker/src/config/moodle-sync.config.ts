/**
 * Configuration du consommateur de la file `moodle-sync` (chantier B-10c).
 *
 * Lue et contrôlée une seule fois, au démarrage du worker, sur le modèle de
 * `email.config.ts` : une configuration invalide empêche le worker de
 * démarrer. Les messages d'erreur nomment les variables fautives mais ne
 * recopient jamais leur valeur (le secret de service en particulier).
 *
 * Variables (documentées dans .env.example) :
 * - MOODLE_SYNC_ACTIF        : true / false (défaut false). À false, le
 *                              consommateur n'est pas démarré et les autres
 *                              variables ne sont pas lues.
 * - MOODLE_SERVICE_URL       : URL de services/moodle-service (défaut
 *                              http://localhost:3003). http ou https, sans
 *                              identifiants, paramètres ni fragment. Avec
 *                              NODE_ENV=production : https obligatoire, sauf
 *                              pour un hôte interne (voir `estHoteInterne`).
 * - MOODLE_SERVICE_SECRET    : secret partagé avec le microservice (en-tête
 *                              X-Service-Token), même valeur des deux côtés.
 *                              Obligatoire ; en production, 32 caractères au
 *                              moins et valeur CHANGE_ME… refusée.
 * - MOODLE_SERVICE_TIMEOUT_MS: délai d'expiration de chaque appel au
 *                              microservice, 5000 à 600000 ms (défaut 70000).
 *                              Doit DÉPASSER 4 × MOODLE_TIMEOUT_MS du
 *                              microservice (voir `MOODLE_SERVICE_TIMEOUT_MS_DEFAUT`).
 * - MOODLE_SYNC_CONCURRENCE  : jobs traités en parallèle, 1 à 10 (défaut 1).
 */

import { lire, lireBooleen, lireEntier } from './lecture-env';

export const MOODLE_SERVICE_URL_DEFAUT = 'http://localhost:3003';

/**
 * Délai par défaut d'un appel au microservice : 70 s.
 *
 * Une route du microservice enchaîne jusqu'à 4 appels Moodle (recherche,
 * création, relecture après une création concurrente, mise à jour), chacun
 * borné par `MOODLE_TIMEOUT_MS` (défaut 15 s côté microservice), soit 60 s
 * au pire. Le délai du worker doit dépasser ce total, avec une marge, faute
 * de quoi le worker abandonnerait (et réessaierait) un appel que le
 * microservice est encore en train de mener à bien. Règle à respecter si
 * l'un des deux délais change :
 *   MOODLE_SERVICE_TIMEOUT_MS > 4 × MOODLE_TIMEOUT_MS (+ une marge de 10 s).
 */
export const MOODLE_SERVICE_TIMEOUT_MS_DEFAUT = 70_000;
export const MOODLE_SERVICE_TIMEOUT_MS_MIN = 5_000;
export const MOODLE_SERVICE_TIMEOUT_MS_MAX = 600_000;

/**
 * Concurrence par défaut : 1. Les événements d'une même transaction sont
 * émis dans l'ordre des dépendances (compte, catégorie, cours, inscriptions)
 * et la file les délivre dans cet ordre : les traiter un par un évite qu'une
 * inscription passe avant la création du cours dont elle dépend
 * (422 DEPENDANCE_ABSENTE).
 */
export const MOODLE_SYNC_CONCURRENCE_DEFAUT = 1;
export const MOODLE_SYNC_CONCURRENCE_MAX = 10;

/** Longueur minimale du secret de service en production (comme le microservice). */
export const LONGUEUR_MIN_SECRET_PRODUCTION = 32;

export interface ConfigMoodleSyncActive {
  actif: true;
  /** URL de base du microservice, sans « / » final. */
  urlService: string;
  secret: string;
  delaiExpirationMs: number;
  concurrence: number;
}

export type ConfigMoodleSync = { actif: false } | ConfigMoodleSyncActive;

export class ConfigMoodleSyncInvalideError extends Error {
  constructor(public readonly problemes: string[]) {
    super(
      `Configuration moodle-sync invalide : ${problemes.join(' ; ')}. ` +
        'Voir la section « Synchronisation Moodle (worker) » de .env.example.',
    );
    this.name = 'ConfigMoodleSyncInvalideError';
  }
}

/**
 * Hôte joignable sans traverser Internet : nom sans point (service du réseau
 * Docker, ex. `moodle-service`, ou `localhost`), boucle locale ou adresse
 * IPv4 privée (RFC 1918). En production, seul un tel hôte peut être appelé
 * en http : le secret de service circule alors sur le réseau interne des
 * conteneurs. Tout autre hôte exige https, pour que le secret ne transite
 * jamais en clair.
 */
export function estHoteInterne(hote: string): boolean {
  if (hote === '[::1]') return true;
  if (!hote.includes('.')) return true;
  const octets = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(hote);
  if (!octets) return false;
  const [a, b] = [Number(octets[1]), Number(octets[2])];
  return (
    a === 10 ||
    a === 127 ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168)
  );
}

function lireUrlService(
  env: NodeJS.ProcessEnv,
  production: boolean,
  problemes: string[],
): string {
  const brute = lire(env, 'MOODLE_SERVICE_URL') ?? MOODLE_SERVICE_URL_DEFAUT;
  let url: URL;
  try {
    url = new URL(brute);
  } catch {
    problemes.push('MOODLE_SERVICE_URL doit être une URL http(s) valide');
    return MOODLE_SERVICE_URL_DEFAUT;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    problemes.push('MOODLE_SERVICE_URL doit commencer par http:// ou https://');
  } else if (url.username || url.password || url.search || url.hash) {
    problemes.push(
      'MOODLE_SERVICE_URL ne doit contenir ni identifiants, ni paramètres, ni fragment',
    );
  } else if (
    production &&
    url.protocol === 'http:' &&
    !estHoteInterne(url.hostname)
  ) {
    problemes.push(
      'MOODLE_SERVICE_URL doit être en https avec NODE_ENV=production, sauf pour un hôte interne (nom de service Docker, boucle locale, adresse privée)',
    );
  }
  return `${url.origin}${url.pathname}`.replace(/\/+$/, '');
}

function lireSecret(
  env: NodeJS.ProcessEnv,
  production: boolean,
  problemes: string[],
): string {
  // « Trimé », comme le microservice, pour que les deux côtés comparent la
  // même valeur.
  const secret = lire(env, 'MOODLE_SERVICE_SECRET');
  if (secret === undefined) {
    problemes.push(
      'MOODLE_SERVICE_SECRET est obligatoire quand MOODLE_SYNC_ACTIF=true',
    );
    return '';
  }
  // Un caractère de contrôle rendrait l'en-tête HTTP invalide : chaque appel
  // échouerait, classé à tort comme une erreur réseau.
  // eslint-disable-next-line no-control-regex
  if (/[\x00-\x1f\x7f]/.test(secret)) {
    problemes.push(
      'MOODLE_SERVICE_SECRET ne doit contenir aucun caractère de contrôle',
    );
  }
  if (production) {
    if (/^change_me/i.test(secret)) {
      problemes.push(
        "MOODLE_SERVICE_SECRET garde sa valeur d'exemple (CHANGE_ME…)",
      );
    } else if (secret.length < LONGUEUR_MIN_SECRET_PRODUCTION) {
      problemes.push(
        `MOODLE_SERVICE_SECRET doit compter au moins ${LONGUEUR_MIN_SECRET_PRODUCTION} caractères avec NODE_ENV=production`,
      );
    }
  }
  return secret;
}

/**
 * Lit et contrôle la configuration du consommateur `moodle-sync`. Lève
 * `ConfigMoodleSyncInvalideError` avec la liste complète des problèmes.
 */
export function chargerConfigMoodleSync(
  env: NodeJS.ProcessEnv = process.env,
): ConfigMoodleSync {
  const problemes: string[] = [];
  const production = lire(env, 'NODE_ENV') === 'production';

  const actif = lireBooleen(env, 'MOODLE_SYNC_ACTIF', false, problemes);
  if (problemes.length > 0) throw new ConfigMoodleSyncInvalideError(problemes);
  if (!actif) return { actif: false };

  const urlService = lireUrlService(env, production, problemes);
  const secret = lireSecret(env, production, problemes);
  const delaiExpirationMs = lireEntier(
    env,
    'MOODLE_SERVICE_TIMEOUT_MS',
    MOODLE_SERVICE_TIMEOUT_MS_DEFAUT,
    MOODLE_SERVICE_TIMEOUT_MS_MIN,
    MOODLE_SERVICE_TIMEOUT_MS_MAX,
    problemes,
  );
  const concurrence = lireEntier(
    env,
    'MOODLE_SYNC_CONCURRENCE',
    MOODLE_SYNC_CONCURRENCE_DEFAUT,
    1,
    MOODLE_SYNC_CONCURRENCE_MAX,
    problemes,
  );

  if (problemes.length > 0) throw new ConfigMoodleSyncInvalideError(problemes);

  return { actif: true, urlService, secret, delaiExpirationMs, concurrence };
}
