import { isAbsolute, resolve } from 'node:path';
import { TYPES_RECONNUS } from './signature-fichier';

/**
 * Configuration du stockage de fichiers (chantier B-04).
 *
 * Deux fonctions partagent les mêmes règles :
 * - `lireConfigStockage` construit la configuration utilisée à l'exécution
 *   (appelée par `config/configuration.ts`), avec des valeurs de repli ;
 * - `listerAnomaliesConfigStockage` refuse au démarrage une configuration
 *   incohérente (appelée par `config/env.validation.ts`). Contrairement aux
 *   secrets JWT, ce contrôle s'applique dans TOUS les environnements : un
 *   pilote Supabase sans URL ne peut fonctionner nulle part.
 *
 * Aucun message d'anomalie ne contient la valeur d'une variable.
 */

export type NomPiloteStockage = 'local' | 'supabase';

export const PILOTES_STOCKAGE: readonly NomPiloteStockage[] = ['local', 'supabase'];

/** Taille maximale par défaut d'un fichier déposé : 10 Mo. */
export const STORAGE_MAX_BYTES_DEFAUT = 10 * 1024 * 1024;

/**
 * Plafond absolu de `STORAGE_MAX_BYTES`. Le fichier est reçu en mémoire avant
 * d'être contrôlé puis confié au pilote : au-delà, une poignée de dépôts
 * simultanés suffirait à saturer la mémoire du serveur.
 */
export const STORAGE_MAX_BYTES_PLAFOND = 50 * 1024 * 1024;

/** Types autorisés par défaut : PDF, JPEG, PNG (scans et photos). */
export const STORAGE_TYPES_AUTORISES_DEFAUT: readonly string[] = [
  'application/pdf',
  'image/jpeg',
  'image/png',
];

/** Répertoire par défaut du pilote local, relatif au répertoire de lancement. */
export const STORAGE_LOCAL_DIR_DEFAUT = 'storage';

/**
 * Délai d'expiration par défaut d'un appel à Supabase Storage. Assez long
 * pour envoyer 10 Mo sur une liaison lente, assez court pour ne jamais
 * bloquer une requête indéfiniment (`.claude/CLAUDE.md`, contraintes réseau).
 */
export const STORAGE_DELAI_EXPIRATION_MS_DEFAUT = 30_000;
const DELAI_EXPIRATION_MS_MIN = 1_000;
const DELAI_EXPIRATION_MS_MAX = 120_000;

/** Durée de validité par défaut d'une URL signée de lecture : 60 secondes. */
export const STORAGE_URL_SIGNEE_DUREE_S_DEFAUT = 60;
const URL_SIGNEE_DUREE_S_MIN = 10;
const URL_SIGNEE_DUREE_S_MAX = 3_600;

/** Nom de bucket Supabase : lettres, chiffres, point, tiret, souligné. */
const BUCKET_VALIDE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,62}$/;

const PREFIXE_VALEUR_EXEMPLE = 'CHANGE_ME';

export interface ConfigSupabaseStockage {
  /** URL du projet Supabase, sans barre finale (ex. https://xyz.supabase.co). */
  url: string;
  bucket: string;
  /** Clé `service_role` : secret, jamais journalisé ni renvoyé. */
  serviceRoleKey: string;
  /** Délai d'expiration de chaque appel HTTP, en millisecondes. */
  delaiExpirationMs: number;
  /** Durée de validité des URL signées de lecture, en secondes. */
  dureeUrlSigneeS: number;
}

export interface ConfigStockage {
  pilote: NomPiloteStockage;
  tailleMaxOctets: number;
  /** Types MIME autorisés, tous reconnus par `signature-fichier.ts`. */
  typesAutorises: string[];
  local: { repertoire: string };
  supabase: ConfigSupabaseStockage;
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

function lireListe(env: Record<string, unknown>, cle: string): string[] {
  return lire(env, cle)
    .split(',')
    .map((element) => element.trim().toLowerCase())
    .filter(Boolean);
}

function borne(valeur: number | null, min: number, max: number, defaut: number): number {
  return valeur !== null && valeur >= min && valeur <= max ? valeur : defaut;
}

/**
 * Construit la configuration d'exécution. Une valeur absente ou invalide
 * prend sa valeur par défaut : les valeurs invalides sont de toute façon
 * refusées au démarrage par `listerAnomaliesConfigStockage`.
 */
export function lireConfigStockage(env: Record<string, unknown>): ConfigStockage {
  const pilote = lire(env, 'STORAGE_DRIVER').toLowerCase();
  const types = lireListe(env, 'STORAGE_TYPES_AUTORISES');

  return {
    pilote: pilote === 'supabase' ? 'supabase' : 'local',
    tailleMaxOctets: borne(
      lireEntier(env, 'STORAGE_MAX_BYTES'),
      1,
      STORAGE_MAX_BYTES_PLAFOND,
      STORAGE_MAX_BYTES_DEFAUT,
    ),
    typesAutorises: types.length > 0 ? types : [...STORAGE_TYPES_AUTORISES_DEFAUT],
    local: {
      repertoire: resolve(lire(env, 'STORAGE_LOCAL_DIR') || STORAGE_LOCAL_DIR_DEFAUT),
    },
    supabase: {
      url: lire(env, 'SUPABASE_URL').replace(/\/+$/, ''),
      bucket: lire(env, 'SUPABASE_STORAGE_BUCKET'),
      serviceRoleKey: lire(env, 'SUPABASE_SERVICE_ROLE_KEY'),
      delaiExpirationMs: borne(
        lireEntier(env, 'STORAGE_DELAI_EXPIRATION_MS'),
        DELAI_EXPIRATION_MS_MIN,
        DELAI_EXPIRATION_MS_MAX,
        STORAGE_DELAI_EXPIRATION_MS_DEFAUT,
      ),
      dureeUrlSigneeS: borne(
        lireEntier(env, 'STORAGE_URL_SIGNEE_DUREE_S'),
        URL_SIGNEE_DUREE_S_MIN,
        URL_SIGNEE_DUREE_S_MAX,
        STORAGE_URL_SIGNEE_DUREE_S_DEFAUT,
      ),
    },
  };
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
 * Anomalies bloquantes de la configuration du stockage (une entrée par
 * problème, sans valeur). Liste vide si la configuration est utilisable.
 */
export function listerAnomaliesConfigStockage(env: Record<string, unknown>): string[] {
  const anomalies: string[] = [];
  const production = env.NODE_ENV === 'production';
  const pilote = lire(env, 'STORAGE_DRIVER').toLowerCase();

  if (pilote !== '' && !PILOTES_STOCKAGE.includes(pilote as NomPiloteStockage)) {
    anomalies.push(`STORAGE_DRIVER : valeur inconnue (attendu : ${PILOTES_STOCKAGE.join(' ou ')})`);
  }

  controlerEntier(env, 'STORAGE_MAX_BYTES', 1, STORAGE_MAX_BYTES_PLAFOND, anomalies);
  controlerEntier(
    env,
    'STORAGE_DELAI_EXPIRATION_MS',
    DELAI_EXPIRATION_MS_MIN,
    DELAI_EXPIRATION_MS_MAX,
    anomalies,
  );
  controlerEntier(
    env,
    'STORAGE_URL_SIGNEE_DUREE_S',
    URL_SIGNEE_DUREE_S_MIN,
    URL_SIGNEE_DUREE_S_MAX,
    anomalies,
  );

  if (lire(env, 'STORAGE_TYPES_AUTORISES') !== '') {
    const types = lireListe(env, 'STORAGE_TYPES_AUTORISES');
    const inconnus = types.filter((type) => !TYPES_RECONNUS.includes(type));
    if (types.length === 0 || inconnus.length > 0) {
      // Un type sans signature binaire connue ne pourrait pas être vérifié :
      // il serait accepté sur la seule foi du type déclaré par le client.
      anomalies.push(
        `STORAGE_TYPES_AUTORISES : types acceptés uniquement parmi ${TYPES_RECONNUS.join(', ')}`,
      );
    }
  }

  if (production) {
    // En production, le choix du stockage doit être explicite : un répertoire
    // relatif par défaut finirait dans le conteneur, perdu à sa recréation et
    // hors de la procédure de sauvegarde (REGLES_IMPLEMENTATION § 4.4).
    if (pilote === '') {
      anomalies.push('STORAGE_DRIVER : absent (obligatoire en production)');
    } else if (pilote === 'local') {
      const repertoire = lire(env, 'STORAGE_LOCAL_DIR');
      if (repertoire === '' || !isAbsolute(repertoire)) {
        anomalies.push('STORAGE_LOCAL_DIR : chemin absolu obligatoire en production');
      }
    }
  }

  if (pilote === 'supabase') {
    anomalies.push(...anomaliesSupabase(env, production));
  }

  return anomalies;
}

function anomaliesSupabase(env: Record<string, unknown>, production: boolean): string[] {
  const anomalies: string[] = [];

  const url = lire(env, 'SUPABASE_URL');
  if (url === '') {
    anomalies.push('SUPABASE_URL : absent ou vide (obligatoire avec STORAGE_DRIVER=supabase)');
  } else {
    let protocole = '';
    try {
      protocole = new URL(url).protocol;
    } catch {
      protocole = '';
    }
    if (protocole !== 'https:' && protocole !== 'http:') {
      anomalies.push('SUPABASE_URL : URL http(s) attendue');
    } else if (production && protocole !== 'https:') {
      anomalies.push('SUPABASE_URL : https obligatoire en production');
    }
  }

  const bucket = lire(env, 'SUPABASE_STORAGE_BUCKET');
  if (bucket === '') {
    anomalies.push(
      'SUPABASE_STORAGE_BUCKET : absent ou vide (obligatoire avec STORAGE_DRIVER=supabase)',
    );
  } else if (!BUCKET_VALIDE.test(bucket)) {
    anomalies.push('SUPABASE_STORAGE_BUCKET : nom de bucket invalide');
  }

  const cle = lire(env, 'SUPABASE_SERVICE_ROLE_KEY');
  if (cle === '') {
    anomalies.push(
      'SUPABASE_SERVICE_ROLE_KEY : absent ou vide (obligatoire avec STORAGE_DRIVER=supabase)',
    );
  } else if (production && cle.toUpperCase().startsWith(PREFIXE_VALEUR_EXEMPLE)) {
    anomalies.push("SUPABASE_SERVICE_ROLE_KEY : valeur d'exemple non remplacée");
  }

  return anomalies;
}
