import {
  ConfigMoodleSyncInvalideError,
  MOODLE_SERVICE_TIMEOUT_MS_DEFAUT,
  MOODLE_SYNC_CONCURRENCE_DEFAUT,
  chargerConfigMoodleSync,
  estHoteInterne,
} from './moodle-sync.config';

const SECRET_LONG = 's3cr3t-de-service-tres-long-0123456789';
const ACTIF = { MOODLE_SYNC_ACTIF: 'true', MOODLE_SERVICE_SECRET: SECRET_LONG };

function erreurDe(env: NodeJS.ProcessEnv): ConfigMoodleSyncInvalideError {
  try {
    chargerConfigMoodleSync(env);
  } catch (erreur) {
    if (erreur instanceof ConfigMoodleSyncInvalideError) return erreur;
    throw erreur;
  }
  throw new Error('aucune erreur levée');
}

describe('chargerConfigMoodleSync', () => {
  it('désactive la synchronisation par défaut, sans exiger de secret', () => {
    expect(chargerConfigMoodleSync({})).toEqual({ actif: false });
    expect(
      chargerConfigMoodleSync({
        MOODLE_SYNC_ACTIF: 'false',
        NODE_ENV: 'production',
        MOODLE_SERVICE_URL: 'pas une url',
      }),
    ).toEqual({ actif: false });
  });

  it('refuse une valeur de MOODLE_SYNC_ACTIF autre que true ou false', () => {
    expect(erreurDe({ MOODLE_SYNC_ACTIF: 'oui' }).problemes).toEqual([
      'MOODLE_SYNC_ACTIF doit valoir true ou false',
    ]);
  });

  it('applique les valeurs par défaut (localhost:3003, 70000 ms, concurrence 1)', () => {
    expect(chargerConfigMoodleSync(ACTIF)).toEqual({
      actif: true,
      urlService: 'http://localhost:3003',
      secret: SECRET_LONG,
      delaiExpirationMs: 70_000,
      concurrence: 1,
    });
    expect(MOODLE_SERVICE_TIMEOUT_MS_DEFAUT).toBe(70_000);
    expect(MOODLE_SYNC_CONCURRENCE_DEFAUT).toBe(1);
  });

  it('le délai par défaut dépasse 4 appels Moodle au délai par défaut du microservice (15 s)', () => {
    expect(MOODLE_SERVICE_TIMEOUT_MS_DEFAUT).toBeGreaterThan(4 * 15_000);
  });

  it('lit toutes les variables et retire le « / » final de l’URL', () => {
    expect(
      chargerConfigMoodleSync({
        ...ACTIF,
        MOODLE_SERVICE_URL: 'https://moodle-sync.isseg.test/service/',
        MOODLE_SERVICE_TIMEOUT_MS: '90000',
        MOODLE_SYNC_CONCURRENCE: '3',
      }),
    ).toEqual({
      actif: true,
      urlService: 'https://moodle-sync.isseg.test/service',
      secret: SECRET_LONG,
      delaiExpirationMs: 90_000,
      concurrence: 3,
    });
  });

  it('liste tous les problèmes à la fois', () => {
    expect(
      erreurDe({
        MOODLE_SYNC_ACTIF: 'true',
        MOODLE_SERVICE_URL: 'ftp://moodle-service',
        MOODLE_SERVICE_TIMEOUT_MS: '1000',
        MOODLE_SYNC_CONCURRENCE: '0',
      }).problemes,
    ).toEqual([
      'MOODLE_SERVICE_URL doit commencer par http:// ou https://',
      'MOODLE_SERVICE_SECRET est obligatoire quand MOODLE_SYNC_ACTIF=true',
      'MOODLE_SERVICE_TIMEOUT_MS doit être un entier entre 5000 et 600000',
      'MOODLE_SYNC_CONCURRENCE doit être un entier entre 1 et 10',
    ]);
  });

  it.each([
    ['pas une url', 'MOODLE_SERVICE_URL doit être une URL http(s) valide'],
    [
      'http://user:mdp@moodle-service:3003',
      'MOODLE_SERVICE_URL ne doit contenir ni identifiants, ni paramètres, ni fragment',
    ],
    [
      'http://moodle-service:3003/?x=1',
      'MOODLE_SERVICE_URL ne doit contenir ni identifiants, ni paramètres, ni fragment',
    ],
  ])('refuse MOODLE_SERVICE_URL=%s', (url, probleme) => {
    expect(erreurDe({ ...ACTIF, MOODLE_SERVICE_URL: url }).problemes).toEqual([
      probleme,
    ]);
  });

  it.each(['abc', '70000.5', '-1', '600001', '4999'])(
    'refuse MOODLE_SERVICE_TIMEOUT_MS=%s',
    (valeur) => {
      expect(
        erreurDe({ ...ACTIF, MOODLE_SERVICE_TIMEOUT_MS: valeur }).problemes,
      ).toEqual([
        'MOODLE_SERVICE_TIMEOUT_MS doit être un entier entre 5000 et 600000',
      ]);
    },
  );

  it('en production, exige https sauf pour un hôte interne', () => {
    const production = { ...ACTIF, NODE_ENV: 'production' };
    expect(
      erreurDe({
        ...production,
        MOODLE_SERVICE_URL: 'http://moodle-sync.isseg.edu.gn',
      }).problemes[0],
    ).toContain('doit être en https avec NODE_ENV=production');
    for (const url of [
      'https://moodle-sync.isseg.edu.gn',
      'http://moodle-service:3003',
      'http://localhost:3003',
      'http://10.0.0.12:3003',
      'http://172.20.0.5:3003',
      'http://192.168.1.10:3003',
    ]) {
      expect(
        chargerConfigMoodleSync({ ...production, MOODLE_SERVICE_URL: url })
          .actif,
      ).toBe(true);
    }
  });

  it('en production, exige un secret de 32 caractères et refuse CHANGE_ME…', () => {
    const production = { MOODLE_SYNC_ACTIF: 'true', NODE_ENV: 'production' };
    expect(
      erreurDe({ ...production, MOODLE_SERVICE_SECRET: 'x'.repeat(31) })
        .problemes,
    ).toEqual([
      'MOODLE_SERVICE_SECRET doit compter au moins 32 caractères avec NODE_ENV=production',
    ]);
    expect(
      erreurDe({
        ...production,
        MOODLE_SERVICE_SECRET: 'CHANGE_ME_secret_de_service_tres_long_0000',
      }).problemes,
    ).toEqual(["MOODLE_SERVICE_SECRET garde sa valeur d'exemple (CHANGE_ME…)"]);
    expect(
      chargerConfigMoodleSync({
        ...production,
        MOODLE_SERVICE_SECRET: 'x'.repeat(32),
      }).actif,
    ).toBe(true);
  });

  it('hors production, accepte un secret court ou d’exemple', () => {
    expect(
      chargerConfigMoodleSync({
        MOODLE_SYNC_ACTIF: 'true',
        MOODLE_SERVICE_SECRET: 'CHANGE_ME',
      }),
    ).toMatchObject({ actif: true, secret: 'CHANGE_ME' });
  });

  it('refuse un secret contenant un caractère de contrôle', () => {
    expect(
      erreurDe({ ...ACTIF, MOODLE_SERVICE_SECRET: 'abc\u0007def' }).problemes,
    ).toEqual([
      'MOODLE_SERVICE_SECRET ne doit contenir aucun caractère de contrôle',
    ]);
  });

  it("ne recopie jamais le secret ni l'URL dans le message d'erreur", () => {
    const erreur = erreurDe({
      MOODLE_SYNC_ACTIF: 'true',
      NODE_ENV: 'production',
      MOODLE_SERVICE_SECRET: 'CHANGE_ME_secret-tres-prive',
      MOODLE_SERVICE_URL: 'http://user:motdepasse-prive@exemple.org',
    });
    expect(erreur.message).not.toContain('secret-tres-prive');
    expect(erreur.message).not.toContain('motdepasse-prive');
  });
});

describe('estHoteInterne', () => {
  it.each([
    ['moodle-service', true],
    ['localhost', true],
    ['127.0.0.1', true],
    ['[::1]', true],
    ['10.1.2.3', true],
    ['172.16.0.1', true],
    ['172.31.255.255', true],
    ['192.168.0.1', true],
    ['172.32.0.1', false],
    ['8.8.8.8', false],
    ['moodle.isseg.edu.gn', false],
  ])('%s → %s', (hote, attendu) => {
    expect(estHoteInterne(hote)).toBe(attendu);
  });
});
