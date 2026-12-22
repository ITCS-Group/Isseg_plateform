/**
 * Configuration du moodle-service, validée au démarrage.
 *
 * Le service refuse de démarrer si une variable est absente ou invalide. Les
 * messages d'erreur ne citent que le NOM des variables fautives, jamais leur
 * valeur : le jeton Moodle et le secret de service ne doivent apparaître dans
 * aucun journal, même en cas d'erreur de configuration.
 */

export interface MoodleConfig {
  /** URL racine de l'instance Moodle, sans barre oblique finale. */
  baseUrl: string;
  /** Jeton du service externe Moodle (`wstoken`). Secret. */
  apiKey: string;
  /** Délai d'expiration de chaque appel au Web Service, en millisecondes. */
  timeoutMs: number;
  /** Méthode d'authentification des comptes créés (`auth` de Moodle). */
  authMethod: string;
  /** Identifiant du rôle Moodle attribué aux étudiants inscrits. */
  roleEtudiantId: number;
  /** Identifiant du rôle Moodle attribué aux enseignants inscrits. */
  roleEnseignantId: number;
  /** Catégorie Moodle parente des catégories de filière (0 = racine). */
  categorieRacineId: number;
}

export interface AppConfig {
  port: number;
  nodeEnv: string;
  /** Secret partagé exigé du worker dans l'en-tête `X-Service-Token`. Secret. */
  serviceSecret: string;
  moodle: MoodleConfig;
}

export const TIMEOUT_MIN_MS = 1000;
export const TIMEOUT_MAX_MS = 120000;
export const TIMEOUT_DEFAUT_MS = 15000;
export const LONGUEUR_MIN_SECRET_PRODUCTION = 32;

type Env = Record<string, string | undefined>;

/** Erreur de configuration : le message ne contient que des noms de variables. */
export class ConfigurationInvalideError extends Error {
  constructor(readonly problemes: string[]) {
    super(
      `Configuration invalide du moodle-service, démarrage refusé :\n - ${problemes.join('\n - ')}`,
    );
    this.name = 'ConfigurationInvalideError';
  }
}

function lireChaine(env: Env, nom: string): string | undefined {
  const valeur = env[nom]?.trim();
  return valeur ? valeur : undefined;
}

/** Entier optionnel avec défaut et bornes ; ajoute un problème si invalide. */
function lireEntier(
  env: Env,
  nom: string,
  defaut: number,
  min: number,
  max: number,
  problemes: string[],
): number {
  const brut = lireChaine(env, nom);
  if (brut === undefined) return defaut;
  if (!/^\d+$/.test(brut)) {
    problemes.push(`${nom} doit être un entier compris entre ${min} et ${max}.`);
    return defaut;
  }
  const valeur = Number(brut);
  if (valeur < min || valeur > max) {
    problemes.push(`${nom} doit être un entier compris entre ${min} et ${max}.`);
    return defaut;
  }
  return valeur;
}

/** Valeur de substitution d'un fichier d'exemple, interdite en production. */
function estValeurParDefaut(valeur: string): boolean {
  return /^change[_-]?me/i.test(valeur);
}

/**
 * Lit et valide l'environnement. Lève `ConfigurationInvalideError` en listant
 * tous les problèmes d'un coup (plutôt qu'un seul par redémarrage).
 */
export function buildConfig(env: Env): AppConfig {
  const problemes: string[] = [];
  const nodeEnv = lireChaine(env, 'NODE_ENV') ?? 'development';
  const production = nodeEnv === 'production';

  // --- MOODLE_BASE_URL ---
  let baseUrl = '';
  const urlBrute = lireChaine(env, 'MOODLE_BASE_URL');
  if (!urlBrute) {
    problemes.push('MOODLE_BASE_URL est obligatoire.');
  } else {
    let url: URL | undefined;
    try {
      url = new URL(urlBrute);
    } catch {
      problemes.push('MOODLE_BASE_URL doit être une URL valide (http ou https).');
    }
    if (url) {
      if (url.protocol !== 'http:' && url.protocol !== 'https:') {
        problemes.push('MOODLE_BASE_URL doit utiliser le protocole http ou https.');
      } else if (production && url.protocol !== 'https:') {
        problemes.push('MOODLE_BASE_URL doit utiliser https en production.');
      } else if (url.username || url.password || url.search || url.hash) {
        problemes.push(
          'MOODLE_BASE_URL ne doit contenir ni identifiants, ni paramètres, ni ancre.',
        );
      } else {
        baseUrl = `${url.origin}${url.pathname}`.replace(/\/+$/, '');
      }
    }
  }

  // --- MOODLE_API_KEY ---
  const apiKey = lireChaine(env, 'MOODLE_API_KEY') ?? '';
  if (!apiKey) {
    problemes.push('MOODLE_API_KEY est obligatoire.');
  } else if (production && estValeurParDefaut(apiKey)) {
    problemes.push("MOODLE_API_KEY garde la valeur d'exemple : interdit en production.");
  }

  // --- MOODLE_SERVICE_SECRET ---
  const serviceSecret = lireChaine(env, 'MOODLE_SERVICE_SECRET') ?? '';
  if (!serviceSecret) {
    problemes.push('MOODLE_SERVICE_SECRET est obligatoire.');
  } else if (production) {
    if (estValeurParDefaut(serviceSecret)) {
      problemes.push(
        "MOODLE_SERVICE_SECRET garde la valeur d'exemple : interdit en production.",
      );
    } else if (serviceSecret.length < LONGUEUR_MIN_SECRET_PRODUCTION) {
      problemes.push(
        `MOODLE_SERVICE_SECRET doit compter au moins ${LONGUEUR_MIN_SECRET_PRODUCTION} caractères en production.`,
      );
    }
  }

  // --- Paramètres numériques ---
  const timeoutMs = lireEntier(
    env,
    'MOODLE_TIMEOUT_MS',
    TIMEOUT_DEFAUT_MS,
    TIMEOUT_MIN_MS,
    TIMEOUT_MAX_MS,
    problemes,
  );
  const port = lireEntier(env, 'PORT', 3003, 1, 65535, problemes);
  // Hypothèses de première version (rôles standard d'une installation Moodle
  // vierge : 5 = student, 3 = editingteacher), paramétrables.
  const roleEtudiantId = lireEntier(env, 'MOODLE_ROLE_ETUDIANT_ID', 5, 1, 2147483647, problemes);
  const roleEnseignantId = lireEntier(
    env,
    'MOODLE_ROLE_ENSEIGNANT_ID',
    3,
    1,
    2147483647,
    problemes,
  );
  const categorieRacineId = lireEntier(
    env,
    'MOODLE_CATEGORIE_RACINE_ID',
    0,
    0,
    2147483647,
    problemes,
  );

  // --- MOODLE_AUTH_METHOD ---
  const authMethod = lireChaine(env, 'MOODLE_AUTH_METHOD') ?? 'manual';
  if (!/^[a-z0-9_]+$/.test(authMethod)) {
    problemes.push(
      "MOODLE_AUTH_METHOD doit être un nom de plugin d'authentification Moodle (minuscules, chiffres, _).",
    );
  }

  if (problemes.length > 0) {
    throw new ConfigurationInvalideError(problemes);
  }

  return {
    port,
    nodeEnv,
    serviceSecret,
    moodle: {
      baseUrl,
      apiKey,
      timeoutMs,
      authMethod,
      roleEtudiantId,
      roleEnseignantId,
      categorieRacineId,
    },
  };
}

/** Fabrique chargée par `ConfigModule` : valide `process.env` au démarrage. */
export default (): AppConfig => buildConfig(process.env);
