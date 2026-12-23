import { isAbsolute, resolve } from 'node:path';
import { TYPES_RECONNUS } from './signature-fichier';

/**
 * Configuration du stockage de fichiers (chantier B-04).
 *
 * **Jamais bloquante** : aucune variable du stockage n'empêche l'API de
 * démarrer, dans aucun environnement. Le choix du fournisseur (disque local,
 * Supabase…) doit pouvoir changer à tout moment sans transformer une
 * variable manquante en panne générale. `lireConfigStockage` construit donc
 * toujours une configuration utilisable :
 * - une valeur absente ou invalide prend sa valeur par défaut ;
 * - un pilote distant (Supabase, S3) incomplet ou douteux est marqué « non
 *   configuré » (`supabase: null`, `s3: null`) : le reste de l'API
 *   fonctionne, seuls les dépôts (et les lectures des fichiers de ce pilote)
 *   répondent 503 ;
 * - chaque anomalie devient un avertissement (`avertissements`), journalisé
 *   une fois au démarrage par `StorageModule`.
 *
 * Aucun avertissement ne contient la valeur d'une variable.
 */

export type NomPiloteStockage = 'local' | 'supabase' | 's3';

export const PILOTES_STOCKAGE: readonly NomPiloteStockage[] = ['local', 'supabase', 's3'];

export function estNomPiloteStockage(valeur: unknown): valeur is NomPiloteStockage {
  return PILOTES_STOCKAGE.includes(valeur as NomPiloteStockage);
}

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

/**
 * Nom de bucket (Supabase ou S3) : lettres, chiffres, point, tiret, souligné.
 * Volontairement plus souple que la règle AWS (minuscules seulement) : les
 * fournisseurs compatibles S3 et Supabase admettent d'autres formes.
 */
const BUCKET_VALIDE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,62}$/;

const PREFIXE_VALEUR_EXEMPLE = 'CHANGE_ME';

/** Préfixe des clés publiques Supabase (nouveau format), utilisables côté navigateur. */
const PREFIXE_CLE_PUBLIQUE = 'sb_publishable_';

/** Conseil commun à tous les refus de clé : quelle clé utiliser à la place. */
export const CONSEIL_CLE_SUPABASE = 'utiliser la clé secrète (service_role ou sb_secret_…)';

const NON_CONFIGURE = 'pilote supabase non configuré';
const S3_NON_CONFIGURE = 'pilote s3 non configuré';

/** Région S3 : « eu-west-3 », « fr-par », « auto » (Cloudflare R2)… */
const REGION_VALIDE = /^[A-Za-z0-9-]{1,40}$/;

export interface ConfigSupabaseStockage {
  /** URL du projet Supabase, sans barre finale (ex. https://xyz.supabase.co). */
  url: string;
  bucket: string;
  /** Clé secrète (`service_role` ou `sb_secret_…`) : jamais journalisée ni renvoyée. */
  serviceRoleKey: string;
  /** Délai d'expiration de chaque appel HTTP, en millisecondes. */
  delaiExpirationMs: number;
  /** Durée de validité des URL signées de lecture, en secondes. */
  dureeUrlSigneeS: number;
}

/**
 * Pilote générique compatible S3 : Amazon S3, MinIO, Cloudflare R2, Scaleway,
 * OVH, Wasabi, Supabase (point d'accès S3)…
 */
export interface ConfigS3Stockage {
  bucket: string;
  region: string;
  /** Point d'accès du fournisseur ; `null` pour Amazon S3. */
  endpoint: string | null;
  /** Adressage « endpoint/bucket/clé » (MinIO, la plupart des compatibles). */
  forcePathStyle: boolean;
  /**
   * `If-None-Match: *` à l'écriture (refus d'écraser côté fournisseur).
   * Désactivable pour un fournisseur qui l'ignore : contrôle HeadObject.
   */
  ecritureConditionnelle: boolean;
  /** Identifiant de clé d'accès : jamais journalisé. */
  accessKeyId: string;
  /** Clé secrète : jamais journalisée ni renvoyée. */
  secretAccessKey: string;
  /** Délai d'expiration de chaque appel, en millisecondes (STORAGE_DELAI_EXPIRATION_MS). */
  delaiExpirationMs: number;
  /** Durée de validité des URL présignées de lecture, en secondes (STORAGE_URL_SIGNEE_DUREE_S). */
  dureeUrlSigneeS: number;
}

export interface ConfigStockage {
  /**
   * Pilote des nouveaux dépôts (STORAGE_DRIVER, `local` si absent ou
   * inconnu). La lecture d'un fichier utilise, elle, le pilote enregistré
   * sur sa ligne `FichierStocke`.
   */
  pilote: NomPiloteStockage;
  tailleMaxOctets: number;
  /** Types MIME autorisés, tous reconnus par `signature-fichier.ts`. */
  typesAutorises: string[];
  /** Le pilote local est toujours disponible. */
  local: { repertoire: string };
  /**
   * Paramètres du pilote Supabase, ou `null` s'il n'est pas configuré
   * (variables absentes, incomplètes ou refusées). Indépendant de
   * STORAGE_DRIVER : des variables complètes suffisent à lire les fichiers
   * déjà déposés chez Supabase, même quand les dépôts se font en local.
   */
  supabase: ConfigSupabaseStockage | null;
  /** Paramètres du pilote S3, ou `null` s'il n'est pas configuré (même règle). */
  s3: ConfigS3Stockage | null;
  /** Anomalies non bloquantes, sans aucune valeur, journalisées au démarrage. */
  avertissements: string[];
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

/** Entier borné : absent → défaut ; invalide → défaut avec avertissement. */
function lireEntierBorne(
  env: Record<string, unknown>,
  cle: string,
  bornes: { min: number; max: number; defaut: number },
  avertissements: string[],
): number {
  if (lire(env, cle) === '') return bornes.defaut;
  const valeur = lireEntier(env, cle);
  if (valeur !== null && valeur >= bornes.min && valeur <= bornes.max) return valeur;
  avertissements.push(
    `${cle} : entier attendu entre ${bornes.min} et ${bornes.max}, valeur par défaut (${bornes.defaut}) utilisée`,
  );
  return bornes.defaut;
}

function lirePilote(
  env: Record<string, unknown>,
  production: boolean,
  avertissements: string[],
): NomPiloteStockage {
  const pilote = lire(env, 'STORAGE_DRIVER').toLowerCase();
  if (pilote === '') {
    if (production) avertissements.push('STORAGE_DRIVER : absent, pilote local utilisé');
    return 'local';
  }
  if (!estNomPiloteStockage(pilote)) {
    avertissements.push(
      `STORAGE_DRIVER : valeur inconnue (attendu : ${PILOTES_STOCKAGE.join(' ou ')}), pilote local utilisé`,
    );
    return 'local';
  }
  return pilote;
}

/** Booléen `true`/`false` (absent → défaut ; autre valeur → défaut avec avertissement). */
function lireBooleen(
  env: Record<string, unknown>,
  cle: string,
  defaut: boolean,
  avertissements: string[],
): boolean {
  const valeur = lire(env, cle).toLowerCase();
  if (valeur === '') return defaut;
  if (valeur === 'true') return true;
  if (valeur === 'false') return false;
  avertissements.push(`${cle} : true ou false attendu, valeur par défaut (${defaut}) utilisée`);
  return defaut;
}

function lireTypes(env: Record<string, unknown>, avertissements: string[]): string[] {
  if (lire(env, 'STORAGE_TYPES_AUTORISES') === '') return [...STORAGE_TYPES_AUTORISES_DEFAUT];

  // Un type sans signature binaire connue ne pourrait pas être vérifié : il
  // serait accepté sur la seule foi du type déclaré par le client. Il est
  // donc écarté, jamais accepté.
  const types = lireListe(env, 'STORAGE_TYPES_AUTORISES');
  const reconnus = [...new Set(types.filter((type) => TYPES_RECONNUS.includes(type)))];
  if (reconnus.length === types.length && reconnus.length > 0) return reconnus;

  const acceptes = `types acceptés uniquement parmi ${TYPES_RECONNUS.join(', ')}`;
  if (reconnus.length === 0) {
    avertissements.push(
      `STORAGE_TYPES_AUTORISES : aucun type reconnu (${acceptes}), types par défaut utilisés`,
    );
    return [...STORAGE_TYPES_AUTORISES_DEFAUT];
  }
  if (reconnus.length < new Set(types).size) {
    avertissements.push(`STORAGE_TYPES_AUTORISES : types inconnus ignorés (${acceptes})`);
  }
  return reconnus;
}

/**
 * Rôle porté par une clé au format JWT (ancien format Supabase : `anon` ou
 * `service_role`), sans vérifier la signature : il s'agit seulement de
 * repérer une erreur de copier-coller. `null` si la clé n'est pas un JWT.
 */
function roleJwt(cle: string): string | null {
  const parties = cle.split('.');
  if (parties.length !== 3) return null;
  try {
    const charge = JSON.parse(Buffer.from(parties[1], 'base64url').toString('utf8')) as unknown;
    const role = (charge as { role?: unknown } | null)?.role;
    return typeof role === 'string' ? role : null;
  } catch {
    return null;
  }
}

/**
 * Problème de la clé Supabase, ou `null` si elle est utilisable. Une clé
 * publique (`sb_publishable_…`, ou JWT de rôle `anon`) est soumise aux règles
 * RLS du bucket privé : tous les dépôts seraient refusés.
 */
export function problemeCleSupabase(cle: string): string | null {
  if (cle === '') return 'absent ou vide';
  if (cle.toUpperCase().startsWith(PREFIXE_VALEUR_EXEMPLE)) return "valeur d'exemple non remplacée";
  if (cle.startsWith(PREFIXE_CLE_PUBLIQUE)) {
    return `clé publique (sb_publishable_…) au lieu de la clé secrète ; ${CONSEIL_CLE_SUPABASE}`;
  }
  if (roleJwt(cle) === 'anon') {
    return `clé publique (JWT de rôle anon) au lieu de la clé secrète ; ${CONSEIL_CLE_SUPABASE}`;
  }
  return null;
}

function lireSupabase(
  env: Record<string, unknown>,
  contexte: {
    pilote: NomPiloteStockage;
    production: boolean;
    delaiExpirationMs: number;
    dureeUrlSigneeS: number;
  },
  avertissements: string[],
): ConfigSupabaseStockage | null {
  const url = lire(env, 'SUPABASE_URL');
  const bucket = lire(env, 'SUPABASE_STORAGE_BUCKET');
  const serviceRoleKey = lire(env, 'SUPABASE_SERVICE_ROLE_KEY');

  // Aucune variable : Supabase n'est simplement pas utilisé. Ce n'est une
  // anomalie que si STORAGE_DRIVER le désigne pour les dépôts.
  if (url === '' && bucket === '' && serviceRoleKey === '') {
    if (contexte.pilote === 'supabase') {
      avertissements.push(
        `SUPABASE_URL, SUPABASE_STORAGE_BUCKET et SUPABASE_SERVICE_ROLE_KEY : absents (${NON_CONFIGURE})`,
      );
    }
    return null;
  }

  const problemes: string[] = [];

  if (url === '') {
    problemes.push('SUPABASE_URL : absent ou vide');
  } else {
    let protocole = '';
    try {
      protocole = new URL(url).protocol;
    } catch {
      protocole = '';
    }
    if (protocole !== 'https:' && protocole !== 'http:') {
      problemes.push('SUPABASE_URL : URL http(s) attendue');
    } else if (contexte.production && protocole !== 'https:') {
      // La clé secrète part dans chaque requête : jamais en clair hors du
      // poste de développement (http reste admis pour un Supabase local).
      problemes.push('SUPABASE_URL : https obligatoire en production');
    }
  }

  if (bucket === '') {
    problemes.push('SUPABASE_STORAGE_BUCKET : absent ou vide');
  } else if (!BUCKET_VALIDE.test(bucket)) {
    problemes.push('SUPABASE_STORAGE_BUCKET : nom de bucket invalide');
  }

  const problemeCle = problemeCleSupabase(serviceRoleKey);
  if (problemeCle) problemes.push(`SUPABASE_SERVICE_ROLE_KEY : ${problemeCle}`);

  if (problemes.length > 0) {
    avertissements.push(...problemes.map((probleme) => `${probleme} (${NON_CONFIGURE})`));
    return null;
  }

  return {
    url: url.replace(/\/+$/, ''),
    bucket,
    serviceRoleKey,
    delaiExpirationMs: contexte.delaiExpirationMs,
    dureeUrlSigneeS: contexte.dureeUrlSigneeS,
  };
}

const VARIABLES_S3 = [
  'S3_BUCKET',
  'S3_REGION',
  'S3_ENDPOINT',
  'S3_ACCESS_KEY_ID',
  'S3_SECRET_ACCESS_KEY',
] as const;

function lireS3(
  env: Record<string, unknown>,
  contexte: {
    pilote: NomPiloteStockage;
    production: boolean;
    delaiExpirationMs: number;
    dureeUrlSigneeS: number;
  },
  avertissements: string[],
): ConfigS3Stockage | null {
  if (VARIABLES_S3.every((cle) => lire(env, cle) === '')) {
    if (contexte.pilote === 's3') {
      avertissements.push(`${VARIABLES_S3.join(', ')} : absents (${S3_NON_CONFIGURE})`);
    }
    return null;
  }

  const problemes: string[] = [];

  const bucket = lire(env, 'S3_BUCKET');
  if (bucket === '') problemes.push('S3_BUCKET : absent ou vide');
  else if (!BUCKET_VALIDE.test(bucket)) problemes.push('S3_BUCKET : nom de bucket invalide');

  const region = lire(env, 'S3_REGION');
  if (region === '') problemes.push('S3_REGION : absent ou vide');
  else if (!REGION_VALIDE.test(region)) problemes.push('S3_REGION : région invalide');

  const endpoint = lire(env, 'S3_ENDPOINT');
  if (endpoint !== '') {
    let adresse: URL | null = null;
    try {
      adresse = new URL(endpoint);
    } catch {
      adresse = null;
    }
    if (!adresse || (adresse.protocol !== 'https:' && adresse.protocol !== 'http:')) {
      problemes.push('S3_ENDPOINT : URL http(s) attendue');
    } else if (adresse.username !== '' || adresse.password !== '') {
      problemes.push('S3_ENDPOINT : identifiants interdits dans l’URL (utiliser S3_ACCESS_KEY_ID)');
    } else if (contexte.production && adresse.protocol !== 'https:') {
      // Avec la signature SigV4, la clé secrète ne transite jamais : http
      // reste admis pour un MinIO sur réseau interne, mais les contenus
      // circulent en clair et les URL présignées doivent rester joignables
      // par les navigateurs.
      avertissements.push(
        'S3_ENDPOINT : http en production, contenus transmis en clair (réservé à un réseau interne)',
      );
    }
  }

  for (const cle of ['S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY'] as const) {
    const valeur = lire(env, cle);
    if (valeur === '') problemes.push(`${cle} : absent ou vide`);
    else if (valeur.toUpperCase().startsWith(PREFIXE_VALEUR_EXEMPLE)) {
      problemes.push(`${cle} : valeur d'exemple non remplacée`);
    }
  }

  const forcePathStyle = lireBooleen(env, 'S3_FORCE_PATH_STYLE', false, avertissements);
  const ecritureConditionnelle = lireBooleen(
    env,
    'S3_ECRITURE_CONDITIONNELLE',
    true,
    avertissements,
  );

  if (problemes.length > 0) {
    avertissements.push(...problemes.map((probleme) => `${probleme} (${S3_NON_CONFIGURE})`));
    return null;
  }

  return {
    bucket,
    region,
    endpoint: endpoint === '' ? null : endpoint.replace(/\/+$/, ''),
    forcePathStyle,
    ecritureConditionnelle,
    accessKeyId: lire(env, 'S3_ACCESS_KEY_ID'),
    secretAccessKey: lire(env, 'S3_SECRET_ACCESS_KEY'),
    delaiExpirationMs: contexte.delaiExpirationMs,
    dureeUrlSigneeS: contexte.dureeUrlSigneeS,
  };
}

/**
 * Construit la configuration d'exécution du stockage. Ne lève jamais
 * d'erreur : toute anomalie devient un avertissement et une valeur de repli.
 */
export function lireConfigStockage(env: Record<string, unknown>): ConfigStockage {
  const avertissements: string[] = [];
  const production = env.NODE_ENV === 'production';

  const pilote = lirePilote(env, production, avertissements);
  const tailleMaxOctets = lireEntierBorne(
    env,
    'STORAGE_MAX_BYTES',
    { min: 1, max: STORAGE_MAX_BYTES_PLAFOND, defaut: STORAGE_MAX_BYTES_DEFAUT },
    avertissements,
  );
  const typesAutorises = lireTypes(env, avertissements);

  const repertoire = lire(env, 'STORAGE_LOCAL_DIR');
  if (production && pilote === 'local' && !isAbsolute(repertoire)) {
    // Un répertoire relatif finirait dans le conteneur, perdu à sa recréation
    // et hors de la procédure de sauvegarde (REGLES_IMPLEMENTATION § 4.4).
    avertissements.push(
      'STORAGE_LOCAL_DIR : chemin absolu recommandé en production (répertoire relatif ou absent, hors sauvegarde)',
    );
  }

  const delaiExpirationMs = lireEntierBorne(
    env,
    'STORAGE_DELAI_EXPIRATION_MS',
    {
      min: DELAI_EXPIRATION_MS_MIN,
      max: DELAI_EXPIRATION_MS_MAX,
      defaut: STORAGE_DELAI_EXPIRATION_MS_DEFAUT,
    },
    avertissements,
  );
  const dureeUrlSigneeS = lireEntierBorne(
    env,
    'STORAGE_URL_SIGNEE_DUREE_S',
    {
      min: URL_SIGNEE_DUREE_S_MIN,
      max: URL_SIGNEE_DUREE_S_MAX,
      defaut: STORAGE_URL_SIGNEE_DUREE_S_DEFAUT,
    },
    avertissements,
  );

  const contexteDistant = { pilote, production, delaiExpirationMs, dureeUrlSigneeS };

  return {
    pilote,
    tailleMaxOctets,
    typesAutorises,
    local: { repertoire: resolve(repertoire || STORAGE_LOCAL_DIR_DEFAUT) },
    supabase: lireSupabase(env, contexteDistant, avertissements),
    s3: lireS3(env, contexteDistant, avertissements),
    avertissements,
  };
}
