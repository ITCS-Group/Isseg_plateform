import { HttpService } from '@nestjs/axios';
import { HttpException, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AxiosError } from 'axios';
import { of, throwError } from 'rxjs';
import { MoodleConfig } from '../config/configuration';
import { MoodleClientService } from './moodle-client.service';
import { MoodleIndisponibleException, MoodleRejetException } from './moodle-errors';

const JETON = 'jeton-secret-4f9a1c2b3d';

const CONFIG_MOODLE: MoodleConfig = {
  baseUrl: 'https://moodle.isseg.test',
  apiKey: JETON,
  timeoutMs: 7000,
  authMethod: 'manual',
  roleEtudiantId: 5,
  roleEnseignantId: 3,
  categorieRacineId: 0,
};

function creerClient() {
  const post = jest.fn();
  const http = { post } as unknown as HttpService;
  const config = { get: (cle: string) => (cle === 'moodle' ? CONFIG_MOODLE : undefined) } as ConfigService;
  return { client: new MoodleClientService(http, config), post };
}

function reponse(status: number, data: unknown) {
  return of({ status, data, statusText: '', headers: {}, config: {} });
}

/** Capture tout ce qui est journalisé, pour vérifier l'absence du jeton. */
function capturerJournaux(): string[] {
  const lignes: string[] = [];
  for (const methode of ['log', 'warn', 'error', 'debug', 'verbose'] as const) {
    jest.spyOn(Logger.prototype, methode).mockImplementation((...args: unknown[]) => {
      lignes.push(args.map((a) => (typeof a === 'string' ? a : JSON.stringify(a))).join(' '));
    });
  }
  return lignes;
}

async function capturerErreur(promesse: Promise<unknown>): Promise<HttpException> {
  try {
    await promesse;
  } catch (erreur) {
    return erreur as HttpException;
  }
  throw new Error("L'appel aurait dû échouer");
}

function sansJeton(erreur: HttpException) {
  expect(erreur.message).not.toContain(JETON);
  expect(JSON.stringify(erreur.getResponse())).not.toContain(JETON);
}

describe('MoodleClientService', () => {
  let journaux: string[];

  beforeEach(() => {
    journaux = capturerJournaux();
  });

  afterEach(() => {
    jest.restoreAllMocks();
    // Aucun journal, quel que soit le scénario, ne doit contenir le jeton.
    expect(journaux.join('\n')).not.toContain(JETON);
  });

  it('poste vers /webservice/rest/server.php avec un délai d’expiration explicite et les tableaux encodés', async () => {
    const { client, post } = creerClient();
    post.mockReturnValue(reponse(200, [{ id: 42 }]));

    const resultat = await client.callFunction('core_user_create_users', {
      users: [{ username: 'a@isseg.test', createpassword: 1 }],
    });

    expect(resultat).toEqual([{ id: 42 }]);
    expect(post).toHaveBeenCalledTimes(1);
    const [url, corps, options] = post.mock.calls[0];
    // Le jeton voyage dans le corps POST, jamais dans l'URL.
    expect(url).toBe('https://moodle.isseg.test/webservice/rest/server.php');
    expect(url).not.toContain(JETON);
    expect(options.timeout).toBe(7000);
    expect(options.signal).toBeInstanceOf(AbortSignal);
    expect(options.maxRedirects).toBe(0);
    const params = new URLSearchParams(corps);
    expect(params.get('wstoken')).toBe(JETON);
    expect(params.get('wsfunction')).toBe('core_user_create_users');
    expect(params.get('moodlewsrestformat')).toBe('json');
    expect(params.get('users[0][username]')).toBe('a@isseg.test');
    expect(params.get('users[0][createpassword]')).toBe('1');
  });

  it('renvoie null pour les fonctions sans valeur de retour (enrol_manual_*)', async () => {
    const { client, post } = creerClient();
    post.mockReturnValue(reponse(200, null));
    await expect(client.callFunction('enrol_manual_enrol_users')).resolves.toBeNull();
  });

  it('ne réessaie jamais : un seul appel HTTP même en cas d’erreur transitoire', async () => {
    const { client, post } = creerClient();
    post.mockReturnValue(reponse(503, 'Service Unavailable'));
    await capturerErreur(client.callFunction('core_course_get_categories'));
    expect(post).toHaveBeenCalledTimes(1);
  });

  describe('exceptions Moodle renvoyées en HTTP 200', () => {
    it('classe une exception de paramètre comme définitive (422) avec son errorcode', async () => {
      const { client, post } = creerClient();
      post.mockReturnValue(
        reponse(200, {
          exception: 'invalid_parameter_exception',
          errorcode: 'invalidparameter',
          message: 'Invalid parameter value detected',
          debuginfo: 'détails internes',
        }),
      );
      const erreur = await capturerErreur(client.callFunction('core_user_create_users'));
      expect(erreur).toBeInstanceOf(MoodleRejetException);
      expect(erreur.getStatus()).toBe(422);
      expect(erreur.getResponse()).toEqual({
        statusCode: 422,
        error: 'MOODLE_REJET',
        code: 'invalidparameter',
        message: 'Invalid parameter value detected',
        reessayable: false,
      });
    });

    it('classe une exception de droits ou de jeton comme définitive (422)', async () => {
      const { client, post } = creerClient();
      post.mockReturnValue(
        reponse(200, {
          exception: 'webservice_access_exception',
          errorcode: 'accessexception',
          message: 'Access control exception',
        }),
      );
      const erreur = await capturerErreur(client.callFunction('core_course_create_courses'));
      expect(erreur.getStatus()).toBe(422);
    });

    it('détecte aussi la forme sans clé exception (errorcode + message)', async () => {
      const { client, post } = creerClient();
      post.mockReturnValue(reponse(200, { errorcode: 'invalidtoken', message: 'Invalid token' }));
      const erreur = await capturerErreur(client.callFunction('core_webservice_get_site_info'));
      expect(erreur).toBeInstanceOf(MoodleRejetException);
    });

    it('classe une exception de base de données Moodle comme transitoire (503)', async () => {
      const { client, post } = creerClient();
      post.mockReturnValue(
        reponse(200, { exception: 'dml_read_exception', errorcode: 'dmlreadexception', message: 'DB' }),
      );
      const erreur = await capturerErreur(client.callFunction('core_user_get_users_by_field'));
      expect(erreur).toBeInstanceOf(MoodleIndisponibleException);
      expect(erreur.getStatus()).toBe(503);
    });

    it('retire le jeton d’un message Moodle qui le citerait', async () => {
      const { client, post } = creerClient();
      post.mockReturnValue(
        reponse(200, {
          exception: 'moodle_exception',
          errorcode: 'invalidtoken',
          message: `Invalid token ${JETON} (wstoken=${JETON})`,
        }),
      );
      const erreur = await capturerErreur(client.callFunction('core_webservice_get_site_info'));
      sansJeton(erreur);
      expect((erreur.getResponse() as { message: string }).message).toContain('***');
    });

    it('ne confond pas un résultat normal avec une exception', async () => {
      const { client, post } = creerClient();
      post.mockReturnValue(reponse(200, { courses: [], warnings: [] }));
      await expect(client.callFunction('core_course_get_courses_by_field')).resolves.toEqual({
        courses: [],
        warnings: [],
      });
    });
  });

  describe('erreurs HTTP et réseau', () => {
    it.each([500, 502, 503, 504, 408, 429])('HTTP %s → transitoire (503)', async (status) => {
      const { client, post } = creerClient();
      post.mockReturnValue(reponse(status, '<html>erreur</html>'));
      const erreur = await capturerErreur(client.callFunction('core_course_get_categories'));
      expect(erreur).toBeInstanceOf(MoodleIndisponibleException);
      expect(erreur.getResponse()).toMatchObject({
        statusCode: 503,
        error: 'MOODLE_INDISPONIBLE',
        reessayable: true,
      });
    });

    it.each([301, 403, 404])('HTTP %s → définitif (422)', async (status) => {
      const { client, post } = creerClient();
      post.mockReturnValue(reponse(status, ''));
      const erreur = await capturerErreur(client.callFunction('core_course_get_categories'));
      expect(erreur).toBeInstanceOf(MoodleRejetException);
      expect(erreur.getResponse()).toMatchObject({ code: `HTTP_${status}` });
    });

    it('délai dépassé → transitoire (503), sans fuite du jeton contenu dans la config axios', async () => {
      const { client, post } = creerClient();
      const axiosErreur = new AxiosError('timeout of 7000ms exceeded', 'ECONNABORTED', {
        data: `wstoken=${JETON}&wsfunction=x`,
      } as never);
      post.mockReturnValue(throwError(() => axiosErreur));
      const erreur = await capturerErreur(client.callFunction('core_course_create_courses'));
      expect(erreur).toBeInstanceOf(MoodleIndisponibleException);
      expect(erreur.message).toMatch(/Délai d'expiration dépassé \(7000 ms\)/);
      sansJeton(erreur);
    });

    it('signal d’abandon déclenché (TimeoutError) → transitoire (503)', async () => {
      const { client, post } = creerClient();
      const abandon = new Error('The operation was aborted due to timeout');
      abandon.name = 'TimeoutError';
      post.mockReturnValue(throwError(() => abandon));
      const erreur = await capturerErreur(client.callFunction('core_course_create_courses'));
      expect(erreur.getStatus()).toBe(503);
      expect(erreur.message).toMatch(/Délai/);
    });

    it('erreur réseau (ECONNREFUSED) → transitoire (503)', async () => {
      const { client, post } = creerClient();
      post.mockReturnValue(
        throwError(() => new AxiosError('connect ECONNREFUSED', 'ECONNREFUSED', { data: `wstoken=${JETON}` } as never)),
      );
      const erreur = await capturerErreur(client.callFunction('core_course_create_courses'));
      expect(erreur.getStatus()).toBe(503);
      expect(erreur.message).toContain('ECONNREFUSED');
      sansJeton(erreur);
    });

    it('page HTML renvoyée en HTTP 200 → transitoire (503)', async () => {
      const { client, post } = creerClient();
      post.mockReturnValue(reponse(200, '<html>Maintenance</html>'));
      const erreur = await capturerErreur(client.callFunction('core_course_create_courses'));
      expect(erreur.getStatus()).toBe(503);
    });
  });

  it('ping appelle core_webservice_get_site_info', async () => {
    const { client, post } = creerClient();
    post.mockReturnValue(reponse(200, { sitename: 'ISSEG Moodle', username: 'isseg-sync-service' }));
    await expect(client.ping()).resolves.toMatchObject({ sitename: 'ISSEG Moodle' });
    expect(new URLSearchParams(post.mock.calls[0][1]).get('wsfunction')).toBe('core_webservice_get_site_info');
  });

  it('ne journalise ni le jeton ni les paramètres (données personnelles)', async () => {
    const { client, post } = creerClient();
    post.mockReturnValue(reponse(200, [{ id: 1 }]));
    await client.callFunction('core_user_create_users', { users: [{ email: 'fatou@isseg.test' }] });
    const tout = journaux.join('\n');
    expect(tout).toContain('core_user_create_users');
    expect(tout).not.toContain('fatou@isseg.test');
  });
});
