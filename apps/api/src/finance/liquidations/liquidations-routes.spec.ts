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
import { RolesGuard } from '../../auth/guards/roles.guard';
import { AuditModule } from '../../common/audit/audit.module';
import configuration from '../../config/configuration';
import { PrismaModule } from '../../database/prisma/prisma.module';
import { PrismaService } from '../../database/prisma/prisma.service';
import { DocumentsModule } from '../../documents/documents.module';
import { NotificationsModule } from '../../notifications/notifications.module';
import { LiquidationsModule } from './liquidations.module';
import { LiquidationsService } from './liquidations.service';

/**
 * Câblage réel de `LiquidationsModule` (F-04) : configuration injectée depuis
 * `configuration.ts`, gardes à rôles configurables et validation des corps, à
 * travers une vraie application HTTP. Service métier simulé.
 */
describe('Routes /liquidations-depense (F-04)', () => {
  const ID = '550e8400-e29b-41d4-a716-446655440000';
  let app: INestApplication;
  let baseUrl: string;
  const liquidations = {
    rolesCreation: () => ['DAF'],
    rolesMandat: () => ['AGENT_COMPTABLE'],
    rolesLecture: () => ['DAF', 'CONTROLEUR_FINANCIER', 'ADMIN', 'AGENT_COMPTABLE'],
    creer: jest.fn(),
    lister: jest.fn(),
    detail: jest.fn(),
    marquerPretAPayer: jest.fn(),
    payer: jest.fn(),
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
        LiquidationsModule,
      ],
      providers: [
        { provide: APP_GUARD, useClass: AuthSimulee },
        { provide: APP_GUARD, useFactory: (r: Reflector) => new RolesGuard(r), inject: [Reflector] },
      ],
    })
      .overrideModule(DocumentsModule)
      .useModule(class DocumentsSimule {})
      .overrideModule(NotificationsModule)
      .useModule(class NotificationsSimule {})
      .overrideProvider(PrismaService)
      .useValue({ auditLog: { create: jest.fn() } })
      .overrideProvider(LiquidationsService)
      .useValue(liquidations)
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
    for (const fn of Object.values(liquidations)) {
      if (jest.isMockFunction(fn)) fn.mockResolvedValue({ id: ID });
    }
  });

  function appel(chemin: string, roles: string, init: RequestInit = {}) {
    return fetch(`${baseUrl}/api/v1/liquidations-depense${chemin}`, {
      ...init,
      headers: { 'content-type': 'application/json', 'x-roles': roles, ...(init.headers ?? {}) },
    });
  }
  const post = (chemin: string, roles: string, body: unknown) =>
    appel(chemin, roles, { method: 'POST', body: JSON.stringify(body) });

  const corps = { engagementId: ID, montant: '750000' };

  it('POST / : 201 pour la DAF, délégation ; 403 pour l’agence comptable, le contrôle et ADMIN', async () => {
    expect((await post('', 'DAF', corps)).status).toBe(201);
    expect(liquidations.creer).toHaveBeenCalledWith(corps, expect.objectContaining({ roles: ['DAF'] }));
    for (const roles of ['AGENT_COMPTABLE', 'CONTROLEUR_FINANCIER', 'ADMIN']) {
      expect((await post('', roles, corps)).status).toBe(403);
    }
  });

  it.each([
    ['montant flottant JSON', { ...corps, montant: 750000 }],
    ['montant à trois décimales', { ...corps, montant: '10.123' }],
    ['montant négatif', { ...corps, montant: '-5' }],
    ['engagement non UUID', { ...corps, engagementId: 'x' }],
    ['engagement absent', { montant: '10' }],
    ['numéro imposé', { ...corps, numero: 'LIQ-1' }],
    ['clé non UUID', { ...corps, cleIdempotence: 'abc' }],
  ])('POST / : 400 (%s)', async (_cas, body) => {
    expect((await post('', 'DAF', body)).status).toBe(400);
    expect(liquidations.creer).not.toHaveBeenCalled();
  });

  it('lecture : DAF, contrôle financier, ADMIN, agence comptable ; filtres transmis ; autres refusés', async () => {
    expect(
      (await appel(`?aTraiter=true&statutMandat=PRET_A_PAYER&engagementId=${ID}&page=1&limit=5`, 'ADMIN'))
        .status,
    ).toBe(200);
    expect(liquidations.lister).toHaveBeenCalledWith(
      { aTraiter: true, statutMandat: 'PRET_A_PAYER', engagementId: ID, page: 1, limit: 5 },
      expect.anything(),
    );
    expect((await appel(`/${ID}`, 'CONTROLEUR_FINANCIER')).status).toBe(200);
    expect((await appel('', 'DIRECTEUR_GENERAL')).status).toBe(403);
    expect((await appel('?statutMandat=INCONNU', 'DAF')).status).toBe(400);
    expect((await appel('/pas-un-uuid', 'DAF')).status).toBe(400);
  });

  it('mandat : agence comptable seulement, version exigée, motif d’annulation obligatoire', async () => {
    expect((await post(`/${ID}/mandat/pret-a-payer`, 'AGENT_COMPTABLE', { version: 1 })).status).toBe(200);
    expect(liquidations.marquerPretAPayer).toHaveBeenCalledWith(ID, { version: 1 }, expect.anything());
    const paiement = { version: 2, referencePaiement: 'VIR-001' };
    expect((await post(`/${ID}/mandat/paiement`, 'AGENT_COMPTABLE', paiement)).status).toBe(200);
    expect(liquidations.payer).toHaveBeenCalledWith(ID, paiement, expect.anything());
    expect((await post(`/${ID}/mandat/paiement`, 'AGENT_COMPTABLE', {})).status).toBe(400);
    expect(
      (await post(`/${ID}/mandat/annulation`, 'AGENT_COMPTABLE', { version: 1, motif: 'Erreur' })).status,
    ).toBe(200);
    expect((await post(`/${ID}/mandat/annulation`, 'AGENT_COMPTABLE', { version: 1 })).status).toBe(400);
    for (const roles of ['DAF', 'CONTROLEUR_FINANCIER', 'ADMIN']) {
      expect((await post(`/${ID}/mandat/paiement`, roles, { version: 2 })).status).toBe(403);
    }
    expect(liquidations.payer).toHaveBeenCalledTimes(1);
  });
});
