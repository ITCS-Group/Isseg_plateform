import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AddressInfo } from 'net';
import { AppModule } from './app.module';
import { configurerApplication } from './app.setup';
import { MoodleClientService } from './moodle-client/moodle-client.service';
import { MoodleIndisponibleException, MoodleRejetException } from './moodle-client/moodle-errors';

/*
 * Tests de l'application assemblée (garde globale, ValidationPipe, routes),
 * servie sur un port local éphémère. Le client Moodle est remplacé par une
 * simulation : aucun appel vers une vraie instance Moodle.
 */

const SECRET = 'secret-de-service-de-test-0123456789abcdef';
const JETON = 'jeton-moodle-de-test-ne-doit-pas-fuiter';
const UUID_USER = '11111111-1111-4111-8111-111111111111';

const VARIABLES = {
  NODE_ENV: 'test',
  MOODLE_BASE_URL: 'https://moodle.isseg.test',
  MOODLE_API_KEY: JETON,
  MOODLE_SERVICE_SECRET: SECRET,
};

describe('Application moodle-service', () => {
  const envOrigine = { ...process.env };
  let app: INestApplication;
  let base: string;
  const callFunction = jest.fn();
  const ping = jest.fn();

  beforeAll(async () => {
    Object.assign(process.env, VARIABLES);
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(MoodleClientService)
      .useValue({ callFunction, ping })
      .compile();
    app = module.createNestApplication({ logger: false });
    configurerApplication(app);
    await app.listen(0, '127.0.0.1');
    const { port } = app.getHttpServer().address() as AddressInfo;
    base = `http://127.0.0.1:${port}`;
  });

  afterAll(async () => {
    await app?.close();
    process.env = envOrigine;
  });

  beforeEach(() => {
    callFunction.mockReset();
    ping.mockReset();
  });

  function poster(chemin: string, corps: unknown, secret: string | null = SECRET) {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (secret !== null) headers['X-Service-Token'] = secret;
    return fetch(`${base}${chemin}`, { method: 'POST', headers, body: JSON.stringify(corps) });
  }

  const UTILISATEUR = { idnumber: UUID_USER, email: 'a@isseg.test', prenom: 'Awa', nom: 'BAH' };

  describe('garde du secret de service', () => {
    it('refuse une requête sans X-Service-Token (401)', async () => {
      const reponse = await poster('/sync/utilisateurs', UTILISATEUR, null);
      expect(reponse.status).toBe(401);
      expect(callFunction).not.toHaveBeenCalled();
    });

    it('refuse un secret faux, y compris de même longueur (401)', async () => {
      for (const faux of ['mauvais', SECRET.replace(/.$/, 'X'), `${SECRET}x`]) {
        const reponse = await poster('/sync/utilisateurs', UTILISATEUR, faux);
        expect(reponse.status).toBe(401);
        expect(await reponse.text()).not.toContain(SECRET);
      }
      expect(callFunction).not.toHaveBeenCalled();
    });

    it('accepte le bon secret', async () => {
      callFunction.mockImplementation(async (fn: string) =>
        fn === 'core_user_get_users_by_field' ? [] : [{ id: 12 }],
      );
      const reponse = await poster('/sync/utilisateurs', UTILISATEUR);
      expect(reponse.status).toBe(200);
      expect(await reponse.json()).toEqual({ moodleId: 12, operation: 'CREE' });
    });

    it('protège toutes les routes de synchronisation', async () => {
      for (const chemin of ['/sync/categories', '/sync/cours', '/sync/inscriptions', '/sync/desinscriptions']) {
        expect((await poster(chemin, {}, null)).status).toBe(401);
      }
    });
  });

  describe('validation des DTO (whitelist + forbidNonWhitelisted)', () => {
    it('rejette un champ non déclaré (400) sans appeler Moodle', async () => {
      const reponse = await poster('/sync/utilisateurs', { ...UTILISATEUR, auth: 'nologin', estAdmin: true });
      expect(reponse.status).toBe(400);
      const corps = await reponse.json();
      expect(JSON.stringify(corps.message)).toMatch(/property auth should not exist/);
      expect(callFunction).not.toHaveBeenCalled();
    });

    it.each([
      ['/sync/utilisateurs', { ...UTILISATEUR, idnumber: 'pas-un-uuid' }],
      ['/sync/utilisateurs', { ...UTILISATEUR, email: 'pas-un-email' }],
      ['/sync/categories', { idnumber: UUID_USER }],
      ['/sync/cours', { idnumber: UUID_USER, shortname: 'X', fullname: 'Y' }],
      ['/sync/inscriptions', { coursIdnumber: UUID_USER, utilisateurIdnumber: UUID_USER, role: 'ADMIN' }],
      ['/sync/desinscriptions', { coursIdnumber: UUID_USER }],
    ])('rejette un corps invalide sur %s (400)', async (chemin, corps) => {
      expect((await poster(chemin, corps)).status).toBe(400);
      expect(callFunction).not.toHaveBeenCalled();
    });
  });

  describe('traduction des erreurs Moodle', () => {
    it('erreur transitoire → 503 réessayable, sans jeton', async () => {
      callFunction.mockRejectedValue(new MoodleIndisponibleException('Délai dépassé'));
      const reponse = await poster('/sync/categories', { idnumber: UUID_USER, nom: 'SEDU' });
      expect(reponse.status).toBe(503);
      const texte = await reponse.text();
      expect(JSON.parse(texte)).toMatchObject({ error: 'MOODLE_INDISPONIBLE', reessayable: true });
      expect(texte).not.toContain(JETON);
    });

    it('erreur définitive → 422 non réessayable', async () => {
      callFunction.mockRejectedValue(new MoodleRejetException('accessexception', 'Access control exception'));
      const reponse = await poster('/sync/categories', { idnumber: UUID_USER, nom: 'SEDU' });
      expect(reponse.status).toBe(422);
      expect(await reponse.json()).toMatchObject({
        error: 'MOODLE_REJET',
        code: 'accessexception',
        reessayable: false,
      });
    });
  });

  describe('GET /health', () => {
    it('est publique et ne renvoie que le nom du site', async () => {
      ping.mockResolvedValue({
        sitename: 'ISSEG Moodle',
        username: 'isseg-sync-service',
        userid: 3,
        siteurl: 'https://moodle.isseg.test',
        release: '4.5.1',
        functions: [{ name: 'core_user_create_users' }],
      });
      const reponse = await fetch(`${base}/health`);
      expect(reponse.status).toBe(200);
      expect(await reponse.json()).toEqual({
        status: 'ok',
        moodle: { joignable: true, sitename: 'ISSEG Moodle' },
      });
    });

    it('répond 503 sans détail quand Moodle est injoignable', async () => {
      ping.mockRejectedValue(new MoodleIndisponibleException(`erreur avec ${JETON}`));
      const reponse = await fetch(`${base}/health`);
      expect(reponse.status).toBe(503);
      const texte = await reponse.text();
      expect(JSON.parse(texte)).toEqual({ status: 'degrade', moodle: { joignable: false, sitename: null } });
      expect(texte).not.toContain(JETON);
    });
  });
});

describe('Démarrage avec une configuration invalide', () => {
  const envOrigine = { ...process.env };

  afterEach(() => {
    process.env = envOrigine;
  });

  it('refuse de démarrer sans MOODLE_SERVICE_SECRET, sans afficher les valeurs', async () => {
    process.env = { ...envOrigine, ...VARIABLES, MOODLE_SERVICE_SECRET: '' };
    let erreur: Error | undefined;
    try {
      await Test.createTestingModule({ imports: [AppModule] }).compile();
    } catch (e) {
      erreur = e as Error;
    }
    expect(erreur?.message).toMatch(/MOODLE_SERVICE_SECRET est obligatoire/);
    expect(erreur?.message).not.toContain(JETON);
  });
});
