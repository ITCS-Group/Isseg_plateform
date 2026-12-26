import {
  CanActivate,
  ExecutionContext,
  INestApplication,
  ValidationPipe,
  VersioningType,
} from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD, Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { PerimetreService } from '../../academic/perimetre/perimetre.service';
import { RolesGuard } from '../../auth/guards/roles.guard';
import { AuditModule } from '../../common/audit/audit.module';
import configuration from '../../config/configuration';
import { PrismaModule } from '../../database/prisma/prisma.module';
import { PrismaService } from '../../database/prisma/prisma.service';
import { NotificationsService } from '../notifications.service';
import { DiffusionsModule } from './diffusions.module';
import { DiffusionsService } from './diffusions.service';

/**
 * Câblage réel de `DiffusionsModule` (B-07) : configuration injectée depuis
 * `configuration.ts`, garde à rôles configurables et validation des corps, à
 * travers une vraie application HTTP. Service métier et Prisma simulés.
 */
describe('Routes /diffusions (B-07)', () => {
  const DIFFUSION_ID = '550e8400-e29b-41d4-a716-446655440000';
  const DEPARTEMENT_ID = '6ba7b810-9dad-41d1-80b4-00c04fd430c8';
  let app: INestApplication;
  let baseUrl: string;
  const diffusions = {
    rolesEmetteurs: jest.fn(),
    emettre: jest.fn(),
    lister: jest.fn(),
    detail: jest.fn(),
    accuses: jest.fn(),
    cibles: jest.fn(),
  };

  /** Authentification simulée : rôles lus dans l'en-tête `x-roles`. */
  class AuthSimulee implements CanActivate {
    canActivate(context: ExecutionContext): boolean {
      const req = context.switchToHttp().getRequest<{ headers: Record<string, string>; user: unknown }>();
      req.user = { id: 'u-1', roles: (req.headers['x-roles'] ?? '').split(',').filter(Boolean) };
      return true;
    }
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, load: [configuration], ignoreEnvFile: true }),
        PrismaModule,
        AuditModule,
        DiffusionsModule,
      ],
      providers: [
        { provide: APP_GUARD, useClass: AuthSimulee },
        { provide: APP_GUARD, useFactory: (r: Reflector) => new RolesGuard(r), inject: [Reflector] },
      ],
    })
      .overrideProvider(PrismaService)
      .useValue({})
      .overrideProvider(NotificationsService)
      .useValue({ notifier: jest.fn() })
      .overrideProvider(PerimetreService)
      .useValue({ pour: jest.fn() })
      .overrideProvider(DiffusionsService)
      .useValue(diffusions)
      .compile();

    app = moduleRef.createNestApplication({ logger: false });
    app.setGlobalPrefix('api');
    app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        transformOptions: { enableImplicitConversion: true },
      }),
    );
    await app.listen(0);
    baseUrl = (await app.getUrl()).replace('[::1]', 'localhost');
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    jest.clearAllMocks();
    diffusions.rolesEmetteurs.mockReturnValue(['ADMIN', 'SECRETARIAT_CENTRAL']);
    const { emettre, lister, detail, accuses, cibles } = diffusions;
    for (const fn of [emettre, lister, detail, accuses, cibles]) {
      fn.mockResolvedValue({ id: DIFFUSION_ID });
    }
  });

  function appel(chemin: string, roles: string, init: RequestInit = {}) {
    return fetch(`${baseUrl}/api/v1/diffusions${chemin}`, {
      ...init,
      headers: { 'content-type': 'application/json', 'x-roles': roles, ...(init.headers ?? {}) },
    });
  }

  const annonce = {
    typeCible: 'DEPARTEMENT',
    cible: DEPARTEMENT_ID,
    publicCible: 'PERSONNEL',
    titre: 'Conseil de département',
    message: 'Réunion jeudi à 10 h.',
  };

  it('POST / : 201 pour un rôle émetteur configuré et pour un rôle à périmètre', async () => {
    const res = await appel('', 'SECRETARIAT_CENTRAL', { method: 'POST', body: JSON.stringify(annonce) });
    expect(res.status).toBe(201);
    expect(diffusions.emettre).toHaveBeenCalledWith(
      annonce,
      expect.objectContaining({ roles: ['SECRETARIAT_CENTRAL'] }),
    );
    const chef = await appel('', 'CHEF_DEPARTEMENT', { method: 'POST', body: JSON.stringify(annonce) });
    expect(chef.status).toBe(201);
  });

  it('403 sur toutes les routes pour un rôle ni émetteur ni à périmètre', async () => {
    for (const roles of ['ENSEIGNANT', 'ETUDIANT', '']) {
      expect((await appel('', roles, { method: 'POST', body: JSON.stringify(annonce) })).status).toBe(403);
      expect((await appel('', roles)).status).toBe(403);
      expect((await appel('/cibles?typeCible=ROLE', roles)).status).toBe(403);
      expect((await appel(`/${DIFFUSION_ID}`, roles)).status).toBe(403);
      expect((await appel(`/${DIFFUSION_ID}/accuses`, roles)).status).toBe(403);
    }
    expect(diffusions.emettre).not.toHaveBeenCalled();
    expect(diffusions.lister).not.toHaveBeenCalled();
  });

  it.each([
    ['type inconnu', { ...annonce, typeCible: 'CLASSE' }],
    ['public inconnu', { ...annonce, publicCible: 'PARENTS' }],
    ['titre vide', { ...annonce, titre: '   ' }],
    ['message trop long', { ...annonce, message: 'x'.repeat(2001) }],
    ['accusé non booléen', { ...annonce, requiertAccuse: 'oui' }],
    ['champ inconnu', { ...annonce, categorie: 'SYSTEME' }],
  ])('POST / : 400 (%s)', async (_cas, body) => {
    const res = await appel('', 'ADMIN', { method: 'POST', body: JSON.stringify(body) });
    expect(res.status).toBe(400);
    expect(diffusions.emettre).not.toHaveBeenCalled();
  });

  it('GET / : pagination transmise au service', async () => {
    expect((await appel('?page=2&limit=5', 'ADMIN')).status).toBe(200);
    expect(diffusions.lister).toHaveBeenCalledWith(
      { page: 2, limit: 5 },
      expect.objectContaining({ roles: ['ADMIN'] }),
    );
  });

  it('GET /cibles : type obligatoire et validé, non confondu avec un identifiant', async () => {
    expect((await appel('/cibles?typeCible=SECTION&limit=100', 'CHEF_DEPARTEMENT')).status).toBe(200);
    expect(diffusions.cibles).toHaveBeenCalledWith(
      expect.objectContaining({ typeCible: 'SECTION', limit: 100 }),
      expect.objectContaining({ roles: ['CHEF_DEPARTEMENT'] }),
    );
    expect((await appel('/cibles', 'ADMIN')).status).toBe(400);
    expect((await appel('/cibles?typeCible=CLASSE', 'ADMIN')).status).toBe(400);
    expect(diffusions.detail).not.toHaveBeenCalled();
  });

  it('GET /:id et /:id/accuses : délégation, UUID et statut validés', async () => {
    expect((await appel(`/${DIFFUSION_ID}`, 'CHEF_SECTION')).status).toBe(200);
    expect(diffusions.detail).toHaveBeenCalledWith(DIFFUSION_ID, expect.anything());
    expect((await appel(`/${DIFFUSION_ID}/accuses?statut=NON_ACCUSE`, 'ADMIN')).status).toBe(200);
    expect(diffusions.accuses).toHaveBeenCalledWith(
      DIFFUSION_ID,
      expect.objectContaining({ statut: 'NON_ACCUSE' }),
      expect.anything(),
    );
    expect((await appel('/pas-un-uuid', 'ADMIN')).status).toBe(400);
    expect((await appel(`/${DIFFUSION_ID}/accuses?statut=PERDU`, 'ADMIN')).status).toBe(400);
  });
});
