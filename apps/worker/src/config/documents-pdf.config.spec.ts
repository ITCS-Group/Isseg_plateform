import {
  ConfigDocumentsPdfInvalideError,
  DOCUMENTS_API_URL_DEFAUT,
  DOCUMENTS_URL_VERIFICATION_DEFAUT,
  chargerConfigDocumentsPdf,
} from './documents-pdf.config';

const SECRET = 's'.repeat(40);

function erreurs(env: NodeJS.ProcessEnv): string[] {
  try {
    chargerConfigDocumentsPdf(env);
  } catch (erreur) {
    if (erreur instanceof ConfigDocumentsPdfInvalideError) return erreur.problemes;
    throw erreur;
  }
  return [];
}

describe('chargerConfigDocumentsPdf', () => {
  it('désactivée par défaut, sans lire les autres variables', () => {
    expect(chargerConfigDocumentsPdf({ DOCUMENTS_API_URL: 'pas une url' })).toEqual({ actif: false });
  });

  it('active avec les valeurs par défaut hors production', () => {
    expect(chargerConfigDocumentsPdf({ DOCUMENTS_ACTIFS: 'true', DOCUMENTS_SERVICE_SECRET: 'dev' })).toEqual({
      actif: true,
      urlApi: DOCUMENTS_API_URL_DEFAUT,
      secret: 'dev',
      urlVerification: DOCUMENTS_URL_VERIFICATION_DEFAUT,
      delaiExpirationMs: 30_000,
      concurrence: 2,
    });
  });

  it('retire le « / » final des URL', () => {
    const config = chargerConfigDocumentsPdf({
      DOCUMENTS_ACTIFS: 'true',
      DOCUMENTS_SERVICE_SECRET: 'dev',
      DOCUMENTS_API_URL: 'http://api:3001/api/v1/',
      DOCUMENTS_URL_VERIFICATION: 'https://isseg.example/verifier/',
    });
    expect(config).toMatchObject({
      urlApi: 'http://api:3001/api/v1',
      urlVerification: 'https://isseg.example/verifier',
    });
  });

  it('booléen invalide : refus', () => {
    expect(erreurs({ DOCUMENTS_ACTIFS: 'oui' })).toEqual(['DOCUMENTS_ACTIFS doit valoir true ou false']);
  });

  it('secret obligatoire, sans caractère de contrôle', () => {
    expect(erreurs({ DOCUMENTS_ACTIFS: 'true' })).toEqual([
      'DOCUMENTS_SERVICE_SECRET est obligatoire quand DOCUMENTS_ACTIFS=true',
    ]);
    expect(erreurs({ DOCUMENTS_ACTIFS: 'true', DOCUMENTS_SERVICE_SECRET: 'a\u0001b' })).toHaveLength(1);
  });

  it('production : secret fort, API en https sauf hôte interne, vérification toujours en https', () => {
    const base = { NODE_ENV: 'production', DOCUMENTS_ACTIFS: 'true' };
    expect(erreurs({ ...base, DOCUMENTS_SERVICE_SECRET: 'court' })).toHaveLength(2);
    expect(erreurs({ ...base, DOCUMENTS_SERVICE_SECRET: 'CHANGE_ME_' + SECRET })).toHaveLength(2);

    const valide = {
      ...base,
      DOCUMENTS_SERVICE_SECRET: SECRET,
      DOCUMENTS_API_URL: 'http://api:3001/api/v1',
      DOCUMENTS_URL_VERIFICATION: 'https://isseg.example/api/v1/documents/verification',
    };
    expect(erreurs(valide)).toEqual([]);
    expect(erreurs({ ...valide, DOCUMENTS_API_URL: 'http://api.isseg.example/api/v1' })).toEqual([
      'DOCUMENTS_API_URL doit être en https avec NODE_ENV=production',
    ]);
    expect(erreurs({ ...valide, DOCUMENTS_URL_VERIFICATION: 'http://localhost:3001/v' })).toEqual([
      'DOCUMENTS_URL_VERIFICATION doit être en https avec NODE_ENV=production',
    ]);
  });

  it('URL avec identifiants ou paramètres, délai et concurrence hors bornes : refus', () => {
    const problemes = erreurs({
      DOCUMENTS_ACTIFS: 'true',
      DOCUMENTS_SERVICE_SECRET: 'dev',
      DOCUMENTS_API_URL: 'http://u:p@api/api/v1',
      DOCUMENTS_URL_VERIFICATION: 'https://isseg.example/v?x=1',
      DOCUMENTS_TIMEOUT_MS: '10',
      DOCUMENTS_CONCURRENCE: '11',
    });
    expect(problemes).toHaveLength(4);
  });

  it('les messages ne recopient jamais le secret', () => {
    const secret = 'CHANGE_ME_secret_particulier';
    const message = (() => {
      try {
        chargerConfigDocumentsPdf({ NODE_ENV: 'production', DOCUMENTS_ACTIFS: 'true', DOCUMENTS_SERVICE_SECRET: secret });
      } catch (erreur) {
        return (erreur as Error).message;
      }
      return '';
    })();
    expect(message).toContain('DOCUMENTS_SERVICE_SECRET');
    expect(message).not.toContain(secret);
  });
});
