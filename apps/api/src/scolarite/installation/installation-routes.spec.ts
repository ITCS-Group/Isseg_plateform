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
import { PerimetreModule } from '../../academic/perimetre/perimetre.module';
import { RolesGuard } from '../../auth/guards/roles.guard';
import { AuditModule } from '../../common/audit/audit.module';
import configuration from '../../config/configuration';
import { PrismaModule } from '../../database/prisma/prisma.module';
import { PrismaService } from '../../database/prisma/prisma.service';
import { DiffusionsModule } from '../../notifications/diffusions/diffusions.module';
import { InstallationModule } from './installation.module';
import { InstallationService } from './installation.service';

/**
 * Câblage réel de `InstallationModule` (S-04) : configuration injectée depuis
 * `configuration.ts`, gardes à rôles configurables, ordre des routes
 * (`ecarts`, `alertes`) et validation des corps. Service métier simulé, avec
 * les rôles de la configuration par défaut.
 */
describe('Routes /installations (S-04)', () => {
  const ID = '550e8400-e29b-41d4-a716-446655440000';
  let app: INestApplication;
  let baseUrl: string;
  const installation = {
    rolesSaisie: () => ['CHEF_SECTION'],
    rolesLecture: () => [
      'CHEF_SECTION',
      'ADMIN',
      'SCOLARITE',
      'DGA_ETUDES',
      'DIRECTEUR_GENERAL',
      'CHEF_DEPARTEMENT',
      'SECRETAIRE_DEPARTEMENT',
    ],
    lister: jest.fn(),
    etablir: jest.fn(),
    annuler: jest.fn(),
    ecarts: jest.fn(),
    alerter: jest.fn(),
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
        InstallationModule,
      ],
      providers: [
        { provide: APP_GUARD, useClass: AuthSimulee },
        { provide: APP_GUARD, useFactory: (r: Reflector) => new RolesGuard(r), inject: [Reflector] },
      ],
    })
      .overrideModule(PerimetreModule)
      .useModule(class PerimetreSimule {})
      .overrideModule(DiffusionsModule)
      .useModule(class DiffusionsSimule {})
      .overrideProvider(PrismaService)
      .useValue({})
      .overrideProvider(InstallationService)
      .useValue(installation)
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
    for (const fn of [
      installation.lister,
      installation.etablir,
      installation.annuler,
      installation.ecarts,
      installation.alerter,
    ]) {
      fn.mockResolvedValue({ id: ID });
    }
  });

  function appel(chemin: string, roles: string, init: RequestInit = {}) {
    return fetch(`${baseUrl}/api/v1/installations${chemin}`, {
      ...init,
      headers: { 'content-type': 'application/json', 'x-roles': roles, ...(init.headers ?? {}) },
    });
  }

  it('POST / : 201 pour le chef de section, délégation ; 403 pour les lecteurs', async () => {
    const corps = { inscriptionId: ID, dateInstallation: '2026-12-10', observations: 'Reçu présenté' };
    const res = await appel('', 'CHEF_SECTION', { method: 'POST', body: JSON.stringify(corps) });
    expect(res.status).toBe(201);
    expect(installation.etablir).toHaveBeenCalledWith(
      corps,
      expect.objectContaining({ roles: ['CHEF_SECTION'] }),
    );
    for (const roles of ['SCOLARITE', 'CHEF_DEPARTEMENT', 'ADMIN', 'ETUDIANT']) {
      expect((await appel('', roles, { method: 'POST', body: JSON.stringify(corps) })).status).toBe(403);
    }
  });

  it.each([
    ['inscription non UUID', { inscriptionId: 'abc' }],
    ['date mal formée', { inscriptionId: ID, dateInstallation: '10/12/2026' }],
    ['champ inconnu', { inscriptionId: ID, statut: 'INSTALLE' }],
  ])('POST / : 400 (%s)', async (_cas, body) => {
    const res = await appel('', 'CHEF_SECTION', { method: 'POST', body: JSON.stringify(body) });
    expect(res.status).toBe(400);
    expect(installation.etablir).not.toHaveBeenCalled();
  });

  it('GET / et /ecarts : lecteurs et rôles à périmètre admis, ETUDIANT et ENSEIGNANT refusés', async () => {
    expect((await appel(`?statut=NON_INSTALLE&sectionId=${ID}&page=1&limit=10`, 'SCOLARITE')).status).toBe(
      200,
    );
    expect(installation.lister).toHaveBeenCalledWith(
      { statut: 'NON_INSTALLE', sectionId: ID, page: 1, limit: 10 },
      expect.anything(),
    );
    expect((await appel('/ecarts', 'CHEF_DEPARTEMENT')).status).toBe(200);
    expect(installation.ecarts).toHaveBeenCalled();
    expect(installation.lister).toHaveBeenCalledTimes(1);
    expect((await appel('?statut=PRESENT', 'SCOLARITE')).status).toBe(400);
    for (const roles of ['ETUDIANT', 'ENSEIGNANT']) {
      expect((await appel('', roles)).status).toBe(403);
      expect((await appel('/ecarts', roles)).status).toBe(403);
    }
  });

  it('POST /alertes (201) et /:id/annulation (200)', async () => {
    const alerte = await appel('/alertes', 'CHEF_SECTION', {
      method: 'POST',
      body: JSON.stringify({ sectionId: ID, message: '35 absents' }),
    });
    expect(alerte.status).toBe(201);
    expect(installation.alerter).toHaveBeenCalledWith(
      { sectionId: ID, message: '35 absents' },
      expect.anything(),
    );
    const annulation = await appel(`/${ID}/annulation`, 'CHEF_SECTION', {
      method: 'POST',
      body: JSON.stringify({ version: 1, motif: 'Erreur d’étudiant' }),
    });
    expect(annulation.status).toBe(200);
    const sansMotif = await appel(`/${ID}/annulation`, 'CHEF_SECTION', {
      method: 'POST',
      body: JSON.stringify({ version: 1 }),
    });
    expect(sansMotif.status).toBe(400);
    expect((await appel(`/${ID}/annulation`, 'SCOLARITE', { method: 'POST', body: '{}' })).status).toBe(403);
  });
});
