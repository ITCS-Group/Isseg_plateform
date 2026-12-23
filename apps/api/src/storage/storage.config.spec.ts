import { resolve } from 'node:path';
import {
  lireConfigStockage,
  problemeCleSupabase,
  STORAGE_DELAI_EXPIRATION_MS_DEFAUT,
  STORAGE_MAX_BYTES_DEFAUT,
  STORAGE_URL_SIGNEE_DUREE_S_DEFAUT,
} from './storage.config';

const SUPABASE_COMPLET = {
  STORAGE_DRIVER: 'supabase',
  SUPABASE_URL: 'https://projet.supabase.co',
  SUPABASE_STORAGE_BUCKET: 'isseg-fichiers',
  SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_cle-de-test',
};

const S3_COMPLET = {
  STORAGE_DRIVER: 's3',
  S3_BUCKET: 'isseg-fichiers',
  S3_REGION: 'eu-west-3',
  S3_ACCESS_KEY_ID: 'AKIAIDENTIFIANTTEST',
  S3_SECRET_ACCESS_KEY: 'secret-s3-tres-confidentiel',
};

/** JWT non signé (seule la charge utile compte pour la détection). */
function jwt(charge: Record<string, unknown>): string {
  const partie = (objet: unknown) => Buffer.from(JSON.stringify(objet)).toString('base64url');
  return `${partie({ alg: 'HS256', typ: 'JWT' })}.${partie(charge)}.signature`;
}

describe('lireConfigStockage', () => {
  it('applique les valeurs par défaut sans aucune variable, sans avertissement', () => {
    const config = lireConfigStockage({});
    expect(config.pilote).toBe('local');
    expect(config.tailleMaxOctets).toBe(STORAGE_MAX_BYTES_DEFAUT);
    expect(config.tailleMaxOctets).toBe(10 * 1024 * 1024);
    expect(config.typesAutorises).toEqual(['application/pdf', 'image/jpeg', 'image/png']);
    expect(config.local.repertoire).toBe(resolve('storage'));
    expect(config.supabase).toBeNull();
    expect(config.s3).toBeNull();
    expect(config.avertissements).toEqual([]);
  });

  it('lit le pilote supabase, la taille, les types et retire la barre finale de l’URL', () => {
    const config = lireConfigStockage({
      ...SUPABASE_COMPLET,
      SUPABASE_URL: 'https://projet.supabase.co///',
      STORAGE_MAX_BYTES: '2048',
      STORAGE_TYPES_AUTORISES: ' application/PDF , image/png ',
      STORAGE_DELAI_EXPIRATION_MS: '5000',
      STORAGE_URL_SIGNEE_DUREE_S: '120',
    });
    expect(config.pilote).toBe('supabase');
    expect(config.tailleMaxOctets).toBe(2048);
    expect(config.typesAutorises).toEqual(['application/pdf', 'image/png']);
    expect(config.supabase).toEqual({
      url: 'https://projet.supabase.co',
      bucket: 'isseg-fichiers',
      serviceRoleKey: 'sb_secret_cle-de-test',
      delaiExpirationMs: 5000,
      dureeUrlSigneeS: 120,
    });
    expect(config.avertissements).toEqual([]);
  });

  it('accepte un pilote supabase complet en production', () => {
    const config = lireConfigStockage({ ...SUPABASE_COMPLET, NODE_ENV: 'production' });
    expect(config.supabase).not.toBeNull();
    expect(config.avertissements).toEqual([]);
  });

  // ── Repli sur le pilote local ────────────────────────────────────────────

  it('retombe sur le pilote local pour un STORAGE_DRIVER inconnu, avec avertissement', () => {
    const config = lireConfigStockage({ STORAGE_DRIVER: 'ftp' });
    expect(config.pilote).toBe('local');
    expect(config.avertissements).toEqual([
      'STORAGE_DRIVER : valeur inconnue (attendu : local ou supabase ou s3), pilote local utilisé',
    ]);
  });

  it('retombe sur le pilote local sans STORAGE_DRIVER ; avertit seulement en production', () => {
    expect(lireConfigStockage({ NODE_ENV: 'development' }).avertissements).toEqual([]);
    const config = lireConfigStockage({ NODE_ENV: 'production' });
    expect(config.pilote).toBe('local');
    expect(config.avertissements).toEqual([
      'STORAGE_DRIVER : absent, pilote local utilisé',
      'STORAGE_LOCAL_DIR : chemin absolu recommandé en production (répertoire relatif ou absent, hors sauvegarde)',
    ]);
  });

  it('avertit seulement d’un STORAGE_LOCAL_DIR relatif en production', () => {
    const relatif = lireConfigStockage({
      NODE_ENV: 'production',
      STORAGE_DRIVER: 'local',
      STORAGE_LOCAL_DIR: 'storage',
    });
    expect(relatif.local.repertoire).toBe(resolve('storage'));
    expect(relatif.avertissements).toEqual([
      'STORAGE_LOCAL_DIR : chemin absolu recommandé en production (répertoire relatif ou absent, hors sauvegarde)',
    ]);
    expect(
      lireConfigStockage({
        NODE_ENV: 'production',
        STORAGE_DRIVER: 'local',
        STORAGE_LOCAL_DIR: resolve('/var/lib/isseg/fichiers'),
      }).avertissements,
    ).toEqual([]);
  });

  // ── Bornes et types ──────────────────────────────────────────────────────

  it.each([
    ['STORAGE_MAX_BYTES', '0', 'tailleMaxOctets', STORAGE_MAX_BYTES_DEFAUT],
    ['STORAGE_MAX_BYTES', String(60 * 1024 * 1024), 'tailleMaxOctets', STORAGE_MAX_BYTES_DEFAUT],
    ['STORAGE_MAX_BYTES', '10e6', 'tailleMaxOctets', STORAGE_MAX_BYTES_DEFAUT],
  ])('remplace %s = %p par la valeur par défaut, avec avertissement', (cle, valeur, champ, defaut) => {
    const config = lireConfigStockage({ [cle]: valeur });
    expect(config[champ as 'tailleMaxOctets']).toBe(defaut);
    expect(config.avertissements).toHaveLength(1);
    expect(config.avertissements[0]).toMatch(new RegExp(`^${cle} : entier attendu entre .* valeur par défaut`));
    // Aucune valeur saisie n'est reprise (« 10e6 » n'apparaît pas).
    if (valeur === '10e6') expect(config.avertissements[0]).not.toContain(valeur);
  });

  it('remplace des délais invalides par les valeurs par défaut', () => {
    const config = lireConfigStockage({
      ...SUPABASE_COMPLET,
      STORAGE_DELAI_EXPIRATION_MS: '500',
      STORAGE_URL_SIGNEE_DUREE_S: '86400',
    });
    expect(config.supabase?.delaiExpirationMs).toBe(STORAGE_DELAI_EXPIRATION_MS_DEFAUT);
    expect(config.supabase?.dureeUrlSigneeS).toBe(STORAGE_URL_SIGNEE_DUREE_S_DEFAUT);
    expect(config.avertissements.map((a) => a.split(' : ')[0])).toEqual([
      'STORAGE_DELAI_EXPIRATION_MS',
      'STORAGE_URL_SIGNEE_DUREE_S',
    ]);
  });

  it('écarte un type autorisé dont la signature binaire est inconnue', () => {
    const config = lireConfigStockage({ STORAGE_TYPES_AUTORISES: 'application/pdf,text/html' });
    expect(config.typesAutorises).toEqual(['application/pdf']);
    expect(config.avertissements).toEqual([
      'STORAGE_TYPES_AUTORISES : types inconnus ignorés (types acceptés uniquement parmi application/pdf, image/jpeg, image/png)',
    ]);
  });

  it('reprend les types par défaut si aucun type n’est reconnu', () => {
    const config = lireConfigStockage({ STORAGE_TYPES_AUTORISES: 'text/html' });
    expect(config.typesAutorises).toEqual(['application/pdf', 'image/jpeg', 'image/png']);
    expect(config.avertissements[0]).toMatch(/aucun type reconnu .* types par défaut utilisés$/);
  });

  // ── Supabase non configuré ───────────────────────────────────────────────

  it('marque supabase non configuré si STORAGE_DRIVER=supabase sans aucune variable', () => {
    const config = lireConfigStockage({ STORAGE_DRIVER: 'supabase' });
    expect(config.pilote).toBe('supabase');
    expect(config.supabase).toBeNull();
    expect(config.avertissements).toEqual([
      'SUPABASE_URL, SUPABASE_STORAGE_BUCKET et SUPABASE_SERVICE_ROLE_KEY : absents (pilote supabase non configuré)',
    ]);
  });

  it('active supabase en lecture même avec STORAGE_DRIVER=local', () => {
    const config = lireConfigStockage({ ...SUPABASE_COMPLET, STORAGE_DRIVER: 'local' });
    expect(config.pilote).toBe('local');
    expect(config.supabase).not.toBeNull();
  });

  it('liste chaque variable supabase manquante, sans bloquer', () => {
    const config = lireConfigStockage({ SUPABASE_URL: 'https://projet.supabase.co' });
    expect(config.supabase).toBeNull();
    expect(config.avertissements).toEqual([
      'SUPABASE_STORAGE_BUCKET : absent ou vide (pilote supabase non configuré)',
      'SUPABASE_SERVICE_ROLE_KEY : absent ou vide (pilote supabase non configuré)',
    ]);
  });

  it('refuse une URL non http(s), un bucket invalide', () => {
    const config = lireConfigStockage({
      ...SUPABASE_COMPLET,
      SUPABASE_URL: 'ftp://projet',
      SUPABASE_STORAGE_BUCKET: '../autre',
    });
    expect(config.supabase).toBeNull();
    expect(config.avertissements).toEqual([
      'SUPABASE_URL : URL http(s) attendue (pilote supabase non configuré)',
      'SUPABASE_STORAGE_BUCKET : nom de bucket invalide (pilote supabase non configuré)',
    ]);
  });

  it('admet http hors production (Supabase local), exige https en production', () => {
    const http = { ...SUPABASE_COMPLET, SUPABASE_URL: 'http://127.0.0.1:54321' };
    expect(lireConfigStockage(http).supabase).not.toBeNull();
    const production = lireConfigStockage({ ...http, NODE_ENV: 'production' });
    expect(production.supabase).toBeNull();
    expect(production.avertissements).toEqual([
      'SUPABASE_URL : https obligatoire en production (pilote supabase non configuré)',
    ]);
  });

  it('refuse la valeur d’exemple de la clé dans tous les environnements', () => {
    const config = lireConfigStockage({
      ...SUPABASE_COMPLET,
      SUPABASE_SERVICE_ROLE_KEY: 'CHANGE_ME_SUPABASE',
    });
    expect(config.supabase).toBeNull();
    expect(config.avertissements).toEqual([
      "SUPABASE_SERVICE_ROLE_KEY : valeur d'exemple non remplacée (pilote supabase non configuré)",
    ]);
  });

  // ── Clé publique ─────────────────────────────────────────────────────────

  it.each([
    ['une clé publique sb_publishable_…', 'sb_publishable_AbCdEf0123456789', 'sb_publishable_'],
    ['un JWT de rôle anon', jwt({ iss: 'supabase', role: 'anon' }), 'JWT de rôle anon'],
  ])('refuse %s : supabase non configuré, sans afficher la clé', (_libelle, cle, indice) => {
    const config = lireConfigStockage({ ...SUPABASE_COMPLET, SUPABASE_SERVICE_ROLE_KEY: cle });
    expect(config.supabase).toBeNull();
    expect(config.avertissements).toHaveLength(1);
    expect(config.avertissements[0]).toContain(indice);
    expect(config.avertissements[0]).toContain('utiliser la clé secrète (service_role ou sb_secret_…)');
    expect(config.avertissements[0]).not.toContain(cle);
  });

  it('accepte une clé secrète sb_secret_… ou un JWT service_role', () => {
    expect(problemeCleSupabase('sb_secret_AbCdEf0123456789')).toBeNull();
    expect(problemeCleSupabase(jwt({ role: 'service_role' }))).toBeNull();
    // Un faux JWT (charge illisible) n'est pas qualifié de clé publique.
    expect(problemeCleSupabase('a.%%%.c')).toBeNull();
  });

  // ── S3 ───────────────────────────────────────────────────────────────────

  it('lit un pilote s3 complet (Amazon S3 : sans point d’accès)', () => {
    const config = lireConfigStockage({ ...S3_COMPLET, STORAGE_DELAI_EXPIRATION_MS: '4000' });
    expect(config.pilote).toBe('s3');
    expect(config.s3).toEqual({
      bucket: 'isseg-fichiers',
      region: 'eu-west-3',
      endpoint: null,
      forcePathStyle: false,
      ecritureConditionnelle: true,
      accessKeyId: 'AKIAIDENTIFIANTTEST',
      secretAccessKey: 'secret-s3-tres-confidentiel',
      delaiExpirationMs: 4000,
      dureeUrlSigneeS: STORAGE_URL_SIGNEE_DUREE_S_DEFAUT,
    });
    expect(config.avertissements).toEqual([]);
  });

  it('lit un point d’accès compatible (MinIO) et le style de chemin', () => {
    const config = lireConfigStockage({
      ...S3_COMPLET,
      S3_ENDPOINT: 'https://minio.isseg.local:9000/',
      S3_REGION: 'us-east-1',
      S3_FORCE_PATH_STYLE: 'true',
      S3_ECRITURE_CONDITIONNELLE: 'false',
    });
    expect(config.s3).toMatchObject({
      endpoint: 'https://minio.isseg.local:9000',
      forcePathStyle: true,
      ecritureConditionnelle: false,
    });
  });

  it('marque s3 non configuré si STORAGE_DRIVER=s3 sans aucune variable', () => {
    const config = lireConfigStockage({ STORAGE_DRIVER: 's3', NODE_ENV: 'production' });
    expect(config.pilote).toBe('s3');
    expect(config.s3).toBeNull();
    expect(config.avertissements).toEqual([
      'S3_BUCKET, S3_REGION, S3_ENDPOINT, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY : absents (pilote s3 non configuré)',
    ]);
  });

  it('liste chaque anomalie s3 sans jamais afficher les identifiants', () => {
    const config = lireConfigStockage({
      S3_BUCKET: '../x',
      S3_REGION: 'eu west',
      S3_ENDPOINT: 'https://AKIAFUITE:secret-dans-url@minio.local',
      S3_ACCESS_KEY_ID: 'AKIAIDENTIFIANTTEST',
      S3_SECRET_ACCESS_KEY: 'CHANGE_ME_S3',
      S3_FORCE_PATH_STYLE: 'oui',
    });
    expect(config.s3).toBeNull();
    expect(config.avertissements).toEqual([
      'S3_FORCE_PATH_STYLE : true ou false attendu, valeur par défaut (false) utilisée',
      'S3_BUCKET : nom de bucket invalide (pilote s3 non configuré)',
      'S3_REGION : région invalide (pilote s3 non configuré)',
      'S3_ENDPOINT : identifiants interdits dans l’URL (utiliser S3_ACCESS_KEY_ID) (pilote s3 non configuré)',
      "S3_SECRET_ACCESS_KEY : valeur d'exemple non remplacée (pilote s3 non configuré)",
    ]);
    const texte = config.avertissements.join('\n');
    expect(texte).not.toContain('AKIA');
    expect(texte).not.toContain('secret-dans-url');
  });

  it('n’avertit que d’un point d’accès http en production (MinIO interne)', () => {
    const config = lireConfigStockage({
      ...S3_COMPLET,
      NODE_ENV: 'production',
      S3_ENDPOINT: 'http://minio:9000',
    });
    expect(config.s3).not.toBeNull();
    expect(config.avertissements).toEqual([
      'S3_ENDPOINT : http en production, contenus transmis en clair (réservé à un réseau interne)',
    ]);
  });

  it('peut activer les trois pilotes à la fois (lecture des anciens fichiers)', () => {
    const config = lireConfigStockage({ ...SUPABASE_COMPLET, ...S3_COMPLET });
    expect(config.pilote).toBe('s3');
    expect(config.supabase).not.toBeNull();
    expect(config.s3).not.toBeNull();
  });

  // ── Secrets ──────────────────────────────────────────────────────────────

  it('ne divulgue jamais une clé dans les avertissements', () => {
    const secret = 'CHANGE_ME_secret-tres-confidentiel';
    const config = lireConfigStockage({
      ...SUPABASE_COMPLET,
      NODE_ENV: 'production',
      SUPABASE_URL: 'http://projet.supabase.co',
      SUPABASE_SERVICE_ROLE_KEY: secret,
      S3_SECRET_ACCESS_KEY: secret,
    });
    expect(config.avertissements.length).toBeGreaterThan(0);
    expect(config.avertissements.join('\n')).not.toContain(secret);
  });
});
