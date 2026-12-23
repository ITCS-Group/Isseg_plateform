/**
 * Configuration du consommateur de la file `documents-pdf` (chantier B-06b).
 *
 * Lue et contrôlée une seule fois, au démarrage du worker, sur le modèle de
 * `moodle-sync.config.ts` : une configuration invalide empêche le worker de
 * démarrer. Les messages nomment les variables fautives sans jamais recopier
 * leur valeur (le secret en particulier).
 *
 * Variables (documentées dans .env.example) :
 * - DOCUMENTS_ACTIFS           : true / false (défaut false). À false, le
 *                                consommateur n'est pas démarré et les autres
 *                                variables ne sont pas lues.
 * - DOCUMENTS_API_URL          : URL de base de l'API, préfixe compris (défaut
 *                                http://localhost:3001/api/v1). Avec
 *                                NODE_ENV=production : https obligatoire, sauf
 *                                pour un hôte interne (`estHoteInterne`).
 * - DOCUMENTS_SERVICE_SECRET   : secret partagé avec l'API (en-tête
 *                                X-Service-Token), même valeur des deux côtés.
 *                                Obligatoire ; en production, 32 caractères au
 *                                moins et valeur CHANGE_ME… refusée.
 * - DOCUMENTS_URL_VERIFICATION : URL publique de vérification imprimée dans le
 *                                QR code, complétée par « /<jeton> » (défaut
 *                                http://localhost:3001/api/v1/documents/verification).
 *                                Avec NODE_ENV=production : https obligatoire
 *                                (elle est lue par des tiers, hors du réseau
 *                                interne).
 * - DOCUMENTS_TIMEOUT_MS       : délai d'expiration de chaque appel à l'API,
 *                                1000 à 600000 ms (défaut 30000).
 * - DOCUMENTS_CONCURRENCE      : jobs traités en parallèle, 1 à 10 (défaut 2).
 */

import { lire, lireBooleen, lireEntier } from './lecture-env';
import { estHoteInterne } from './moodle-sync.config';

export const DOCUMENTS_API_URL_DEFAUT = 'http://localhost:3001/api/v1';
export const DOCUMENTS_URL_VERIFICATION_DEFAUT = 'http://localhost:3001/api/v1/documents/verification';

/**
 * Délai par défaut d'un appel à l'API : 30 s. Le dépôt du PDF inclut son
 * archivage par le stockage (B-04), qui peut lui-même appeler un fournisseur
 * distant (Supabase, S3) : le délai doit couvrir ce trajet.
 */
export const DOCUMENTS_TIMEOUT_MS_DEFAUT = 30_000;
export const DOCUMENTS_TIMEOUT_MS_MIN = 1_000;
export const DOCUMENTS_TIMEOUT_MS_MAX = 600_000;

/** Les documents sont indépendants : un peu de parallélisme, borné. */
export const DOCUMENTS_CONCURRENCE_DEFAUT = 2;
export const DOCUMENTS_CONCURRENCE_MAX = 10;

export const LONGUEUR_MIN_SECRET_DOCUMENTS_PRODUCTION = 32;

export interface ConfigDocumentsPdfActive {
  actif: true;
  /** URL de base de l'API (préfixe `/api/v1` compris), sans « / » final. */
  urlApi: string;
  secret: string;
  /** URL de vérification publique, sans « / » final. */
  urlVerification: string;
  delaiExpirationMs: number;
  concurrence: number;
}

export type ConfigDocumentsPdf = { actif: false } | ConfigDocumentsPdfActive;

export class ConfigDocumentsPdfInvalideError extends Error {
  constructor(public readonly problemes: string[]) {
    super(
      `Configuration documents-pdf invalide : ${problemes.join(' ; ')}. ` +
        'Voir la section « Documents PDF (worker) » de .env.example.',
    );
    this.name = 'ConfigDocumentsPdfInvalideError';
  }
}

function lireUrl(
  env: NodeJS.ProcessEnv,
  nom: string,
  defaut: string,
  exigerHttps: (hote: string) => boolean,
  problemes: string[],
): string {
  const brute = lire(env, nom) ?? defaut;
  let url: URL;
  try {
    url = new URL(brute);
  } catch {
    problemes.push(`${nom} doit être une URL http(s) valide`);
    return defaut;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    problemes.push(`${nom} doit commencer par http:// ou https://`);
  } else if (url.username || url.password || url.search || url.hash) {
    problemes.push(`${nom} ne doit contenir ni identifiants, ni paramètres, ni fragment`);
  } else if (url.protocol === 'http:' && exigerHttps(url.hostname)) {
    problemes.push(`${nom} doit être en https avec NODE_ENV=production`);
  }
  return `${url.origin}${url.pathname}`.replace(/\/+$/, '');
}

function lireSecret(env: NodeJS.ProcessEnv, production: boolean, problemes: string[]): string {
  // « Trimé », comme l'API, pour que les deux côtés comparent la même valeur.
  const secret = lire(env, 'DOCUMENTS_SERVICE_SECRET');
  if (secret === undefined) {
    problemes.push('DOCUMENTS_SERVICE_SECRET est obligatoire quand DOCUMENTS_ACTIFS=true');
    return '';
  }
  // eslint-disable-next-line no-control-regex
  if (/[\x00-\x1f\x7f]/.test(secret)) {
    problemes.push('DOCUMENTS_SERVICE_SECRET ne doit contenir aucun caractère de contrôle');
  }
  if (production) {
    if (/^change_me/i.test(secret)) {
      problemes.push("DOCUMENTS_SERVICE_SECRET garde sa valeur d'exemple (CHANGE_ME…)");
    } else if (secret.length < LONGUEUR_MIN_SECRET_DOCUMENTS_PRODUCTION) {
      problemes.push(
        `DOCUMENTS_SERVICE_SECRET doit compter au moins ${LONGUEUR_MIN_SECRET_DOCUMENTS_PRODUCTION} caractères avec NODE_ENV=production`,
      );
    }
  }
  return secret;
}

/**
 * Lit et contrôle la configuration du consommateur `documents-pdf`. Lève
 * `ConfigDocumentsPdfInvalideError` avec la liste complète des problèmes.
 */
export function chargerConfigDocumentsPdf(env: NodeJS.ProcessEnv = process.env): ConfigDocumentsPdf {
  const problemes: string[] = [];
  const production = lire(env, 'NODE_ENV') === 'production';

  const actif = lireBooleen(env, 'DOCUMENTS_ACTIFS', false, problemes);
  if (problemes.length > 0) throw new ConfigDocumentsPdfInvalideError(problemes);
  if (!actif) return { actif: false };

  // L'API peut être jointe en http sur le réseau interne des conteneurs ; la
  // vérification est publique et exige https en production, sans exception.
  const urlApi = lireUrl(
    env,
    'DOCUMENTS_API_URL',
    DOCUMENTS_API_URL_DEFAUT,
    (hote) => production && !estHoteInterne(hote),
    problemes,
  );
  const secret = lireSecret(env, production, problemes);
  const urlVerification = lireUrl(
    env,
    'DOCUMENTS_URL_VERIFICATION',
    DOCUMENTS_URL_VERIFICATION_DEFAUT,
    () => production,
    problemes,
  );
  const delaiExpirationMs = lireEntier(
    env,
    'DOCUMENTS_TIMEOUT_MS',
    DOCUMENTS_TIMEOUT_MS_DEFAUT,
    DOCUMENTS_TIMEOUT_MS_MIN,
    DOCUMENTS_TIMEOUT_MS_MAX,
    problemes,
  );
  const concurrence = lireEntier(
    env,
    'DOCUMENTS_CONCURRENCE',
    DOCUMENTS_CONCURRENCE_DEFAUT,
    1,
    DOCUMENTS_CONCURRENCE_MAX,
    problemes,
  );

  if (problemes.length > 0) throw new ConfigDocumentsPdfInvalideError(problemes);

  return { actif: true, urlApi, secret, urlVerification, delaiExpirationMs, concurrence };
}
