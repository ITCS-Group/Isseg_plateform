import { resolve } from 'node:path';
import {
  listerAnomaliesConfigStockage,
  lireConfigStockage,
  STORAGE_DELAI_EXPIRATION_MS_DEFAUT,
  STORAGE_MAX_BYTES_DEFAUT,
  STORAGE_URL_SIGNEE_DUREE_S_DEFAUT,
} from './storage.config';

const SUPABASE_COMPLET = {
  STORAGE_DRIVER: 'supabase',
  SUPABASE_URL: 'https://projet.supabase.co',
  SUPABASE_STORAGE_BUCKET: 'isseg-fichiers',
  SUPABASE_SERVICE_ROLE_KEY: 'cle-service-role-de-test',
};

describe('lireConfigStockage', () => {
  it('applique les valeurs par défaut sans aucune variable', () => {
    const config = lireConfigStockage({});
    expect(config.pilote).toBe('local');
    expect(config.tailleMaxOctets).toBe(STORAGE_MAX_BYTES_DEFAUT);
    expect(config.tailleMaxOctets).toBe(10 * 1024 * 1024);
    expect(config.typesAutorises).toEqual(['application/pdf', 'image/jpeg', 'image/png']);
    expect(config.local.repertoire).toBe(resolve('storage'));
    expect(config.supabase.delaiExpirationMs).toBe(STORAGE_DELAI_EXPIRATION_MS_DEFAUT);
    expect(config.supabase.dureeUrlSigneeS).toBe(STORAGE_URL_SIGNEE_DUREE_S_DEFAUT);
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
    expect(config.supabase.url).toBe('https://projet.supabase.co');
    expect(config.supabase.delaiExpirationMs).toBe(5000);
    expect(config.supabase.dureeUrlSigneeS).toBe(120);
  });

  it('retombe sur les valeurs par défaut pour une valeur invalide', () => {
    const config = lireConfigStockage({ STORAGE_MAX_BYTES: '10e6', STORAGE_DELAI_EXPIRATION_MS: '0' });
    expect(config.tailleMaxOctets).toBe(STORAGE_MAX_BYTES_DEFAUT);
    expect(config.supabase.delaiExpirationMs).toBe(STORAGE_DELAI_EXPIRATION_MS_DEFAUT);
  });
});

describe('listerAnomaliesConfigStockage', () => {
  it('accepte la configuration par défaut hors production', () => {
    expect(listerAnomaliesConfigStockage({})).toEqual([]);
    expect(listerAnomaliesConfigStockage({ NODE_ENV: 'development' })).toEqual([]);
  });

  it('accepte un pilote supabase complet', () => {
    expect(listerAnomaliesConfigStockage(SUPABASE_COMPLET)).toEqual([]);
    expect(
      listerAnomaliesConfigStockage({ ...SUPABASE_COMPLET, NODE_ENV: 'production' }),
    ).toEqual([]);
  });

  it('refuse un pilote inconnu', () => {
    expect(listerAnomaliesConfigStockage({ STORAGE_DRIVER: 's3' })).toEqual([
      'STORAGE_DRIVER : valeur inconnue (attendu : local ou supabase)',
    ]);
  });

  it('exige les trois variables Supabase avec STORAGE_DRIVER=supabase', () => {
    expect(listerAnomaliesConfigStockage({ STORAGE_DRIVER: 'supabase' })).toEqual([
      'SUPABASE_URL : absent ou vide (obligatoire avec STORAGE_DRIVER=supabase)',
      'SUPABASE_STORAGE_BUCKET : absent ou vide (obligatoire avec STORAGE_DRIVER=supabase)',
      'SUPABASE_SERVICE_ROLE_KEY : absent ou vide (obligatoire avec STORAGE_DRIVER=supabase)',
    ]);
  });

  it('refuse une URL non http(s), un bucket invalide', () => {
    expect(
      listerAnomaliesConfigStockage({
        ...SUPABASE_COMPLET,
        SUPABASE_URL: 'ftp://projet',
        SUPABASE_STORAGE_BUCKET: '../autre',
      }),
    ).toEqual([
      'SUPABASE_URL : URL http(s) attendue',
      'SUPABASE_STORAGE_BUCKET : nom de bucket invalide',
    ]);
  });

  it('exige https et une vraie clé en production', () => {
    expect(
      listerAnomaliesConfigStockage({
        ...SUPABASE_COMPLET,
        NODE_ENV: 'production',
        SUPABASE_URL: 'http://projet.supabase.co',
        SUPABASE_SERVICE_ROLE_KEY: 'CHANGE_ME_SUPABASE',
      }),
    ).toEqual([
      'SUPABASE_URL : https obligatoire en production',
      "SUPABASE_SERVICE_ROLE_KEY : valeur d'exemple non remplacée",
    ]);
  });

  it('exige en production un pilote explicite et un répertoire local absolu', () => {
    expect(listerAnomaliesConfigStockage({ NODE_ENV: 'production' })).toEqual([
      'STORAGE_DRIVER : absent (obligatoire en production)',
    ]);
    expect(
      listerAnomaliesConfigStockage({
        NODE_ENV: 'production',
        STORAGE_DRIVER: 'local',
        STORAGE_LOCAL_DIR: 'storage',
      }),
    ).toEqual(['STORAGE_LOCAL_DIR : chemin absolu obligatoire en production']);
    expect(
      listerAnomaliesConfigStockage({
        NODE_ENV: 'production',
        STORAGE_DRIVER: 'local',
        STORAGE_LOCAL_DIR: resolve('/var/lib/isseg/fichiers'),
      }),
    ).toEqual([]);
  });

  it.each([
    ['STORAGE_MAX_BYTES', '0'],
    ['STORAGE_MAX_BYTES', String(60 * 1024 * 1024)],
    ['STORAGE_MAX_BYTES', 'dix'],
    ['STORAGE_DELAI_EXPIRATION_MS', '500'],
    ['STORAGE_URL_SIGNEE_DUREE_S', '86400'],
  ])('refuse %s = %p', (cle, valeur) => {
    const anomalies = listerAnomaliesConfigStockage({ [cle]: valeur });
    expect(anomalies).toHaveLength(1);
    expect(anomalies[0]).toMatch(new RegExp(`^${cle} : entier attendu entre`));
  });

  it('refuse un type autorisé dont la signature binaire est inconnue', () => {
    expect(
      listerAnomaliesConfigStockage({ STORAGE_TYPES_AUTORISES: 'application/pdf,text/html' }),
    ).toEqual([
      'STORAGE_TYPES_AUTORISES : types acceptés uniquement parmi application/pdf, image/jpeg, image/png',
    ]);
  });

  it('ne divulgue jamais la clé service_role dans les anomalies', () => {
    const secret = 'CHANGE_ME_secret-tres-confidentiel';
    const anomalies = listerAnomaliesConfigStockage({
      ...SUPABASE_COMPLET,
      NODE_ENV: 'production',
      SUPABASE_SERVICE_ROLE_KEY: secret,
    });
    expect(anomalies.join('\n')).not.toContain(secret);
  });
});
