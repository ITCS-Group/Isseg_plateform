import { UnauthorizedException, ValidationPipe, VersioningType } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import cookieParser from 'cookie-parser';
import { AuthController } from '../auth/auth.controller';
import { AuthService } from '../auth/auth.service';
import configuration from '../config/configuration';
import { DocumentsController } from '../documents/documents.controller';
import { DocumentsService } from '../documents/documents.service';
import { AppareilsConnusService } from './appareils-connus.service';
import { LimitationModule } from './limitation.module';
import { adresseComptee, LimitationRequetesGuard } from './limitation-requetes.guard';

/**
 * Limitation à travers une vraie application HTTP, compteurs en mémoire. Les
 * requêtes arrivent de 127.0.0.1, déclaré proxy de confiance ou non.
 */
describe('Limitation des requêtes (P0.2)', () => {
  const VARIABLES = {
    LIMITE_LECTURE_PAR_MINUTE: '3',
    LIMITE_ANONYME_PAR_MINUTE: '2',
    LIMITE_VERIFICATION_PAR_MINUTE: '2',
    LIMITE_RAFRAICHISSEMENT_PAR_MINUTE: '2',
    LIMITE_CONNEXION_COMPTE_IP_PAR_MINUTE: '2',
    LIMITE_CONNEXION_COMPTE_PAR_MINUTE: '3',
    LIMITE_CONNEXION_IP_PAR_MINUTE: '12',
    LIMITE_CONNEXION_ECHECS_IP_PAR_QUART_HEURE: '4',
  };
  const envInitial = process.env;
  const auth = { login: jest.fn(), refresh: jest.fn(), getProfile: jest.fn(), logout: jest.fn() };
  const documents = { verifier: jest.fn() };
  const jwt = new JwtService();
  let app: NestExpressApplication;
  let baseUrl: string;

  async function demarrer(proxys: string[]) {
    process.env = { ...envInitial, ...VARIABLES, NODE_ENV: 'test' };
    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, load: [configuration], ignoreEnvFile: true }),
        LimitationModule,
      ],
      controllers: [AuthController, DocumentsController],
      providers: [
        { provide: AuthService, useValue: auth },
        { provide: DocumentsService, useValue: documents },
        { provide: APP_GUARD, useClass: LimitationRequetesGuard },
      ],
    }).compile();
    app = moduleRef.createNestApplication<NestExpressApplication>({ logger: false });
    app.set('trust proxy', proxys.length > 0 ? proxys : false);
    app.use(cookieParser());
    // Le guard JWT n'est pas monté ici : seule la limitation est testée.
    app.use((req: { user?: unknown }, _res: unknown, suivant: () => void) => {
      req.user = { id: 'u' };
      suivant();
    });
    app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
    app.useGlobalPipes(new ValidationPipe({ whitelist: true }));
    await app.listen(0, '127.0.0.1');
    baseUrl = await app.getUrl();
  }

  beforeEach(() => {
    auth.login.mockResolvedValue({ accessToken: 'a', refreshToken: 'r' });
    auth.refresh.mockResolvedValue({ accessToken: 'a', refreshToken: 'r' });
    auth.getProfile.mockResolvedValue({});
    documents.verifier.mockResolvedValue({});
  });
  afterEach(async () => {
    process.env = envInitial;
    await app.close();
  });

  const acces = (sub: string, options: object = { expiresIn: '15m' }, secret = 'CHANGE_ME_IN_PRODUCTION') =>
    jwt.sign({ sub }, { secret, ...options });
  const profil = (jeton: string | null, ip = '41.0.0.1') =>
    fetch(`${baseUrl}/v1/auth/me`, {
      headers: { 'x-forwarded-for': ip, ...(jeton && { authorization: `Bearer ${jeton}` }) },
    });
  const connexion = (email: unknown, ip = '41.0.0.1', cookie = '') =>
    fetch(`${baseUrl}/v1/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': ip, cookie },
      body: JSON.stringify({ email, motDePasse: 'motdepasse' }),
    });
  const statuts = async (n: number, appel: (i: number) => Promise<Response>) => {
    const resultats: number[] = [];
    for (let i = 0; i < n; i++) resultats.push((await appel(i)).status);
    return resultats;
  };

  describe('derrière un proxy de confiance', () => {
    beforeEach(() => demarrer(['127.0.0.1']));

    it('compte chaque utilisateur séparément derrière une même IP', async () => {
      expect(await statuts(4, () => profil(acces('u1')))).toEqual([200, 200, 200, 429]);
      expect(await statuts(3, () => profil(acces('u2')))).toEqual([200, 200, 200]);
      // Changer d'IP ne donne pas de nouveau quota.
      expect((await profil(acces('u1'), '41.0.0.9')).status).toBe(429);
    });

    it('429 : Retry-After et message en français', async () => {
      await statuts(3, () => profil(acces('u1')));
      const reponse = await profil(acces('u1'));
      expect(Number(reponse.headers.get('retry-after'))).toBeGreaterThan(0);
      expect(await reponse.json()).toMatchObject({ message: expect.stringContaining('Trop de requêtes') });
    });

    it('un jeton falsifié est compté sur l’IP, jamais sur l’utilisateur annoncé', async () => {
      const faux = (i: number) => acces(`victime${i}`, {}, 'autre-secret');
      expect(await statuts(3, (i) => profil(faux(i)))).toEqual([200, 200, 429]);
      expect((await profil(acces('victime0'))).status).toBe(200);
    });

    it('un jeton expiré ne consomme ni le quota de l’IP ni celui de l’utilisateur', async () => {
      const expire = acces('u1', { expiresIn: -10 });
      expect(await statuts(4, () => profil(expire))).toEqual([200, 200, 200, 429]);
      expect((await profil(acces('u1'))).status).toBe(200);
      expect((await profil(null)).status).toBe(200);
    });

    it('connexion : limitée par compte et IP, sans bloquer les autres comptes', async () => {
      expect(await statuts(3, () => connexion('a@isseg.gn'))).toEqual([200, 200, 429]);
      expect((await connexion(' A@ISSEG.gn ')).status).toBe(429);
      expect((await connexion('b@isseg.gn')).status).toBe(200);
      expect(auth.login).toHaveBeenCalledTimes(3);
    });

    it('connexion : un compte visé depuis plusieurs IP est limité', async () => {
      expect(await statuts(4, (i) => connexion('a@isseg.gn', `41.0.1.${i}`))).toEqual([200, 200, 200, 429]);
    });

    it('connexion : une IP déjà refusée n’use plus le quota du compte', async () => {
      await statuts(6, () => connexion('a@isseg.gn'));
      expect((await connexion('a@isseg.gn', '41.0.0.2')).status).toBe(200);
    });

    it('connexion : de nombreuses réussites depuis une même IP restent permises', async () => {
      expect(await statuts(12, (i) => connexion(`e${i}@isseg.gn`))).toEqual(Array(12).fill(200));
      expect((await connexion('e13@isseg.gn')).status).toBe(429);
    });

    it('connexion : les échecs d’une IP sur plusieurs comptes sont plafonnés', async () => {
      auth.login.mockRejectedValue(new UnauthorizedException());
      expect(await statuts(5, (i) => connexion(`e${i}@isseg.gn`))).toEqual([401, 401, 401, 401, 429]);
      expect((await connexion('e9@isseg.gn', '41.0.0.2')).status).toBe(401);
    });

    describe('appareil connu', () => {
      const titulaire = { id: 'u1', email: 'a@isseg.gn', motDePasseHash: 'h' };
      const cookie = (compte = titulaire) =>
        `appareilConnu=${app.get(AppareilsConnusService, { strict: false }).emettre(compte, null)}`;

      it('passe malgré les quotas du compte et de l’IP épuisés par un tiers', async () => {
        auth.login.mockRejectedValue(new UnauthorizedException());
        await statuts(4, (i) => connexion('a@isseg.gn', `41.0.1.${i}`));
        await statuts(5, (i) => connexion(`e${i}@isseg.gn`));
        auth.login.mockResolvedValue({ accessToken: 'a', refreshToken: 'r' });
        expect((await connexion('a@isseg.gn')).status).toBe(429);
        expect((await connexion('a@isseg.gn', '41.0.0.1', cookie())).status).toBe(200);
      });

      it('garde sa propre limite par minute', async () => {
        const unique = cookie();
        const essais = await statuts(3, (i) => connexion('a@isseg.gn', `41.0.3.${i}`, unique));
        expect(essais).toEqual([200, 200, 429]);
      });

      it('ne sert à rien pour un autre compte, ni falsifié', async () => {
        const faux = `appareilConnu=${jwt.sign({ sub: 'u1', type: 'appareil', jti: 'x' }, { secret: 'autre' })}`;
        expect(await statuts(3, () => connexion('b@isseg.gn', '41.0.0.1', cookie()))).toEqual([200, 200, 429]);
        expect(await statuts(3, () => connexion('c@isseg.gn', '41.0.0.1', faux))).toEqual([200, 200, 429]);
      });

      it('le cookie est posé, HttpOnly, seulement si la connexion réussit', async () => {
        auth.login.mockResolvedValueOnce({ accessToken: 'a', refreshToken: 'r', jetonAppareil: 'jeton' });
        const pose = (await connexion('a@isseg.gn')).headers.get('set-cookie') ?? '';
        expect(pose).toMatch(/appareilConnu=jeton; Max-Age=7776000; Path=\/api\/v1\/auth;.*HttpOnly; SameSite=Strict/);
        auth.login.mockRejectedValueOnce(new UnauthorizedException());
        expect((await connexion('b@isseg.gn')).headers.get('set-cookie')).toBeNull();
      });
    });

    it('connexion : une panne du serveur n’est pas comptée comme un échec', async () => {
      auth.login.mockRejectedValue(new Error('base injoignable'));
      await statuts(5, (i) => connexion(`e${i}@isseg.gn`));
      auth.login.mockResolvedValue({ accessToken: 'a', refreshToken: 'r' });
      expect((await connexion('z@isseg.gn')).status).toBe(200);
    });

    it('connexion : un e-mail qui n’est pas un texte est refusé par la validation', async () => {
      expect((await connexion({ $ne: null })).status).toBe(400);
    });

    it('renouvellement : compté par utilisateur du cookie', async () => {
      const renouveler = (sub: string) =>
        fetch(`${baseUrl}/v1/auth/refresh`, {
          method: 'POST',
          headers: {
            cookie: `refreshToken=${acces(sub, { expiresIn: '7d' }, 'CHANGE_ME_REFRESH_IN_PRODUCTION')}`,
          },
        });
      expect(await statuts(3, () => renouveler('u1'))).toEqual([200, 200, 429]);
      expect((await renouveler('u2')).status).toBe(200);
    });

    it('vérification publique : par IP, sans toucher au quota anonyme', async () => {
      const verifier = () =>
        fetch(`${baseUrl}/v1/documents/verification/x`, { headers: { 'x-forwarded-for': '41.0.0.1' } });
      expect(await statuts(3, verifier)).toEqual([200, 200, 429]);
      expect((await profil(null)).status).toBe(200);
    });
  });

  it('sans proxy de confiance, X-Forwarded-For est ignoré', async () => {
    await demarrer([]);
    expect(await statuts(3, (i) => profil(null, `41.0.2.${i}`))).toEqual([200, 200, 429]);
  });

  it.each([
    [undefined, 'inconnue'],
    ['41.0.0.1', '41.0.0.1'],
    ['::ffff:41.0.0.1', '41.0.0.1'],
    ['2001:db8:1:2:3:4:5:6', '2001:db8:1:2'],
    ['2001:0db8:1:2::9', '2001:db8:1:2'],
    ['2001:db8::9', '2001:db8:0:0'],
    ['::1', '0:0:0:0'],
    ['fe80::1%eth0', 'fe80:0:0:0'],
  ])('adresse comptée pour %s : %s', (ip, attendu) => {
    expect(adresseComptee(ip)).toBe(attendu);
  });
});
