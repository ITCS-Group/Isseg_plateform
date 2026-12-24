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
import { RolesGuard } from '../auth/guards/roles.guard';
import { AuditModule } from '../common/audit/audit.module';
import configuration from '../config/configuration';
import { PrismaModule } from '../database/prisma/prisma.module';
import { PrismaService } from '../database/prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import { CircuitsModule } from './circuits.module';
import { CircuitsService } from './circuits.service';

/**
 * Câblage réel de `CircuitsModule` (C-04) : configuration injectée depuis
 * `configuration.ts`, garde de suivi configurable, ordre des routes et
 * validation des corps. Service métier simulé.
 */
describe('Routes /circuits (C-04)', () => {
  const ID = '550e8400-e29b-41d4-a716-446655440000';
  let app: INestApplication;
  let baseUrl: string;
  const circuits = {
    rolesSuivi: jest.fn(),
    definitions: jest.fn(),
    aTraiter: jest.fn(),
    lister: jest.fn(),
    relancer: jest.fn(),
    detail: jest.fn(),
    decider: jest.fn(),
    annuler: jest.fn(),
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
        CircuitsModule,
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
      .overrideProvider(CircuitsService)
      .useValue(circuits)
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
    circuits.rolesSuivi.mockReturnValue(['SECRETARIAT_CENTRAL', 'DGA_ETUDES']);
    circuits.definitions.mockReturnValue([]);
    for (const fn of [
      circuits.aTraiter,
      circuits.lister,
      circuits.relancer,
      circuits.detail,
      circuits.decider,
      circuits.annuler,
    ]) {
      fn.mockResolvedValue({ id: ID });
    }
  });

  function appel(chemin: string, roles: string, init: RequestInit = {}) {
    return fetch(`${baseUrl}/api/v1/circuits${chemin}`, {
      ...init,
      headers: { 'content-type': 'application/json', 'x-roles': roles, ...(init.headers ?? {}) },
    });
  }

  it('définitions et « à traiter » : tout compte authentifié', async () => {
    expect((await appel('/definitions', 'ETUDIANT')).status).toBe(200);
    expect((await appel('/a-traiter?circuit=REPRISE_COURS&page=1&limit=5', 'CHEF_SECTION')).status).toBe(200);
    expect(circuits.aTraiter).toHaveBeenCalledWith(
      { circuit: 'REPRISE_COURS', page: 1, limit: 5 },
      expect.objectContaining({ roles: ['CHEF_SECTION'] }),
    );
    expect(circuits.detail).not.toHaveBeenCalled();
  });

  it('suivi et relances : rôles de suivi seulement', async () => {
    expect((await appel('/instances?statut=EN_COURS&enRetard=true', 'DGA_ETUDES')).status).toBe(200);
    expect(circuits.lister).toHaveBeenCalledWith({ statut: 'EN_COURS', enRetard: true, page: 1, limit: 20 });
    expect((await appel('/instances', 'ADMIN')).status).toBe(403);
    expect((await appel('/instances?enRetard=peut-etre', 'DGA_ETUDES')).status).toBe(400);
    expect((await appel('/relances', 'SECRETARIAT_CENTRAL', { method: 'POST' })).status).toBe(200);
    expect(circuits.relancer).toHaveBeenCalledWith('u-1');
    expect((await appel('/relances', 'CHEF_SECTION', { method: 'POST' })).status).toBe(403);
  });

  it('décision : délégation, corps validé, UUID validé', async () => {
    const corps = { version: 2, decision: 'DEFAVORABLE', commentaire: 'Dossier incomplet' };
    const res = await appel(`/instances/${ID}/decisions`, 'CHEF_SECTION', {
      method: 'POST',
      body: JSON.stringify(corps),
    });
    expect(res.status).toBe(201);
    expect(circuits.decider).toHaveBeenCalledWith(ID, corps, expect.objectContaining({ id: 'u-1' }));
    for (const invalide of [
      { version: 2, decision: 'VALIDE' },
      { decision: 'FAIT' },
      { version: 2, decision: 'FAIT', etapeIndex: 3 },
    ]) {
      const r = await appel(`/instances/${ID}/decisions`, 'CHEF_SECTION', {
        method: 'POST',
        body: JSON.stringify(invalide),
      });
      expect(r.status).toBe(400);
    }
    expect((await appel('/instances/pas-un-uuid', 'DGA_ETUDES')).status).toBe(400);
  });

  it('annulation : 200, motif obligatoire', async () => {
    const ok = await appel(`/instances/${ID}/annulation`, 'ETUDIANT', {
      method: 'POST',
      body: JSON.stringify({ version: 1, motif: 'Je renonce' }),
    });
    expect(ok.status).toBe(200);
    const sansMotif = await appel(`/instances/${ID}/annulation`, 'ETUDIANT', {
      method: 'POST',
      body: JSON.stringify({ version: 1 }),
    });
    expect(sansMotif.status).toBe(400);
  });
});
