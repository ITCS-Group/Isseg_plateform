import { buildConfig, ConfigurationInvalideError } from './configuration';

const SECRET_LONG = 's'.repeat(40);
const JETON = 'jeton-moodle-tres-secret-0123456789';

function envValide(surcharges: Record<string, string | undefined> = {}) {
  return {
    MOODLE_BASE_URL: 'https://moodle.isseg.test',
    MOODLE_API_KEY: JETON,
    MOODLE_SERVICE_SECRET: SECRET_LONG,
    ...surcharges,
  };
}

function problemes(env: Record<string, string | undefined>): string[] {
  try {
    buildConfig(env);
  } catch (erreur) {
    expect(erreur).toBeInstanceOf(ConfigurationInvalideError);
    return (erreur as ConfigurationInvalideError).problemes;
  }
  throw new Error('buildConfig aurait dû refuser cette configuration');
}

describe('buildConfig', () => {
  it('applique les valeurs par défaut documentées', () => {
    const config = buildConfig(envValide());
    expect(config.moodle).toEqual({
      baseUrl: 'https://moodle.isseg.test',
      apiKey: JETON,
      timeoutMs: 15000,
      authMethod: 'manual',
      roleEtudiantId: 5,
      roleEnseignantId: 3,
      categorieRacineId: 0,
    });
    expect(config.port).toBe(3003);
    expect(config.serviceSecret).toBe(SECRET_LONG);
  });

  it('retire la barre oblique finale de MOODLE_BASE_URL et garde un sous-chemin', () => {
    expect(buildConfig(envValide({ MOODLE_BASE_URL: 'https://isseg.test/moodle/' })).moodle.baseUrl).toBe(
      'https://isseg.test/moodle',
    );
  });

  it('lit les paramètres surchargés', () => {
    const config = buildConfig(
      envValide({
        MOODLE_TIMEOUT_MS: '5000',
        MOODLE_AUTH_METHOD: 'oauth2',
        MOODLE_ROLE_ETUDIANT_ID: '9',
        MOODLE_ROLE_ENSEIGNANT_ID: '4',
        MOODLE_CATEGORIE_RACINE_ID: '12',
      }),
    );
    expect(config.moodle).toMatchObject({
      timeoutMs: 5000,
      authMethod: 'oauth2',
      roleEtudiantId: 9,
      roleEnseignantId: 4,
      categorieRacineId: 12,
    });
  });

  it('exige MOODLE_BASE_URL, MOODLE_API_KEY et MOODLE_SERVICE_SECRET, en listant tout', () => {
    expect(problemes({})).toEqual([
      'MOODLE_BASE_URL est obligatoire.',
      'MOODLE_API_KEY est obligatoire.',
      'MOODLE_SERVICE_SECRET est obligatoire.',
    ]);
  });

  it('refuse une URL invalide ou dans un autre protocole', () => {
    expect(problemes(envValide({ MOODLE_BASE_URL: 'pas une url' }))[0]).toMatch(/URL valide/);
    expect(problemes(envValide({ MOODLE_BASE_URL: 'ftp://moodle.test' }))[0]).toMatch(/http ou https/);
    expect(problemes(envValide({ MOODLE_BASE_URL: 'https://u:p@moodle.test' }))[0]).toMatch(
      /identifiants/,
    );
  });

  it('accepte http hors production mais exige https en production', () => {
    expect(buildConfig(envValide({ MOODLE_BASE_URL: 'http://localhost:8090' })).moodle.baseUrl).toBe(
      'http://localhost:8090',
    );
    expect(
      problemes(envValide({ NODE_ENV: 'production', MOODLE_BASE_URL: 'http://moodle.test' })),
    ).toEqual(['MOODLE_BASE_URL doit utiliser https en production.']);
  });

  it.each(['999', '120001', 'abc', '-5', '15000.5'])('refuse MOODLE_TIMEOUT_MS=%s', (valeur) => {
    expect(problemes(envValide({ MOODLE_TIMEOUT_MS: valeur }))).toEqual([
      'MOODLE_TIMEOUT_MS doit être un entier compris entre 1000 et 120000.',
    ]);
  });

  it.each(['1000', '120000'])('accepte la borne MOODLE_TIMEOUT_MS=%s', (valeur) => {
    expect(buildConfig(envValide({ MOODLE_TIMEOUT_MS: valeur })).moodle.timeoutMs).toBe(Number(valeur));
  });

  it('exige un secret de service de 32 caractères minimum en production seulement', () => {
    expect(buildConfig(envValide({ MOODLE_SERVICE_SECRET: 'court' })).serviceSecret).toBe('court');
    expect(problemes(envValide({ NODE_ENV: 'production', MOODLE_SERVICE_SECRET: 'x'.repeat(31) }))).toEqual(
      ['MOODLE_SERVICE_SECRET doit compter au moins 32 caractères en production.'],
    );
    expect(
      buildConfig(envValide({ NODE_ENV: 'production', MOODLE_SERVICE_SECRET: 'x'.repeat(32) }))
        .serviceSecret,
    ).toHaveLength(32);
  });

  it("refuse en production les valeurs d'exemple CHANGE_ME", () => {
    expect(
      problemes(
        envValide({
          NODE_ENV: 'production',
          MOODLE_API_KEY: 'CHANGE_ME',
          MOODLE_SERVICE_SECRET: 'CHANGE_ME_secret_de_service_tres_long_0000',
        }),
      ),
    ).toEqual([
      "MOODLE_API_KEY garde la valeur d'exemple : interdit en production.",
      "MOODLE_SERVICE_SECRET garde la valeur d'exemple : interdit en production.",
    ]);
  });

  it('refuse des identifiants de rôle ou de catégorie invalides et une méthode d’authentification fantaisiste', () => {
    expect(
      problemes(
        envValide({
          MOODLE_ROLE_ETUDIANT_ID: '0',
          MOODLE_ROLE_ENSEIGNANT_ID: 'trois',
          MOODLE_CATEGORIE_RACINE_ID: '-1',
          MOODLE_AUTH_METHOD: 'Manual; DROP',
        }),
      ),
    ).toHaveLength(4);
  });

  it('ne cite jamais la valeur du jeton ni du secret dans le message', () => {
    const jetonInvalide = 'CHANGE_ME-jeton-a-ne-jamais-afficher';
    const secretCourt = 'secret-court-a-ne-jamais-afficher';
    try {
      buildConfig({
        NODE_ENV: 'production',
        MOODLE_BASE_URL: 'http://moodle.test',
        MOODLE_API_KEY: jetonInvalide,
        MOODLE_SERVICE_SECRET: secretCourt,
      });
      throw new Error('aurait dû échouer');
    } catch (erreur) {
      const message = (erreur as Error).message;
      expect(message).toMatch(/démarrage refusé/);
      expect(message).not.toContain(jetonInvalide);
      expect(message).not.toContain(secretCourt);
      expect(message).not.toContain('moodle.test');
    }
  });
});
