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
import { DiffusionsModule } from '../../notifications/diffusions/diffusions.module';
import { StorageModule } from '../../storage/storage.module';
import { CourrierModule } from '../courrier.module';
import { CourrierService } from '../courrier.service';
import { DiffusionActesService } from './diffusion-actes.service';

/**
 * Câblage réel des routes de diffusion des actes (C-02) : gardes à rôles
 * configurables du courrier, routes ouvertes aux destinataires, validation
 * des corps. Services métier simulés.
 */
describe('Routes /courriers/:id/diffusions et /actes-recus (C-02)', () => {
  const ID = '550e8400-e29b-41d4-a716-446655440000';
  const DIFFUSION_ID = '6ba7b810-9dad-41d1-80b4-00c04fd430c8';
  let app: INestApplication;
  let baseUrl: string;
  const actes = {
    diffuser: jest.fn(),
    lister: jest.fn(),
    accuses: jest.fn(),
    actesRecus: jest.fn(),
    acteRecu: jest.fn(),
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
        CourrierModule,
      ],
      providers: [
        { provide: APP_GUARD, useClass: AuthSimulee },
        { provide: APP_GUARD, useFactory: (r: Reflector) => new RolesGuard(r), inject: [Reflector] },
      ],
    })
      .overrideModule(DocumentsModule)
      .useModule(class DocumentsSimule {})
      .overrideModule(StorageModule)
      .useModule(class StockageSimule {})
      .overrideModule(DiffusionsModule)
      .useModule(class DiffusionsSimule {})
      .overrideProvider(PrismaService)
      .useValue({})
      .overrideProvider(CourrierService)
      .useValue({
        rolesEcriture: () => ['SECRETARIAT_CENTRAL'],
        rolesLecture: () => ['SECRETARIAT_CENTRAL', 'DIRECTEUR_GENERAL'],
      })
      .overrideProvider(DiffusionActesService)
      .useValue(actes)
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
    for (const fn of Object.values(actes)) fn.mockResolvedValue({ id: ID });
  });

  function appel(chemin: string, roles: string, init: RequestInit = {}) {
    return fetch(`${baseUrl}/api/v1${chemin}`, {
      ...init,
      headers: { 'content-type': 'application/json', 'x-roles': roles, ...(init.headers ?? {}) },
    });
  }

  const cible = { typeCible: 'ROLE', cible: 'ENSEIGNANT', message: 'Pour application.' };

  it('POST /courriers/:id/diffusions : 201 pour le Secrétariat central, délégation', async () => {
    const res = await appel(`/courriers/${ID}/diffusions`, 'SECRETARIAT_CENTRAL', {
      method: 'POST',
      body: JSON.stringify(cible),
    });
    expect(res.status).toBe(201);
    expect(actes.diffuser).toHaveBeenCalledWith(ID, cible, expect.objectContaining({ id: 'u-1' }));
  });

  it('diffusion refusée (403) au DG lecteur et aux autres rôles', async () => {
    for (const roles of ['DIRECTEUR_GENERAL', 'ADMIN', 'ENSEIGNANT']) {
      const res = await appel(`/courriers/${ID}/diffusions`, roles, {
        method: 'POST',
        body: JSON.stringify(cible),
      });
      expect(res.status).toBe(403);
    }
    expect(actes.diffuser).not.toHaveBeenCalled();
  });

  it.each([
    ['type inconnu', { ...cible, typeCible: 'CLASSE' }],
    ['titre imposé', { ...cible, titre: 'Autre titre' }],
    ['lien imposé', { ...cible, lien: '/ailleurs' }],
    ['message vide', { ...cible, message: '  ' }],
  ])('POST : 400 (%s)', async (_cas, body) => {
    const res = await appel(`/courriers/${ID}/diffusions`, 'SECRETARIAT_CENTRAL', {
      method: 'POST',
      body: JSON.stringify(body),
    });
    expect(res.status).toBe(400);
    expect(actes.diffuser).not.toHaveBeenCalled();
  });

  it('suivi : lecteurs du registre admis, autres refusés, UUID validés', async () => {
    expect((await appel(`/courriers/${ID}/diffusions?page=1&limit=5`, 'DIRECTEUR_GENERAL')).status).toBe(200);
    expect(actes.lister).toHaveBeenCalledWith(ID, { page: 1, limit: 5 });
    const accuses = await appel(
      `/courriers/${ID}/diffusions/${DIFFUSION_ID}/accuses?statut=NON_ACCUSE`,
      'SECRETARIAT_CENTRAL',
    );
    expect(accuses.status).toBe(200);
    expect(actes.accuses).toHaveBeenCalledWith(
      ID,
      DIFFUSION_ID,
      expect.objectContaining({ statut: 'NON_ACCUSE' }),
      expect.anything(),
    );
    expect((await appel(`/courriers/${ID}/diffusions`, 'ENSEIGNANT')).status).toBe(403);
    expect((await appel(`/courriers/${ID}/diffusions/abc/accuses`, 'SECRETARIAT_CENTRAL')).status).toBe(400);
  });

  it('/actes-recus : ouvert à tout compte authentifié', async () => {
    expect((await appel('/actes-recus?page=2&limit=10', 'ENSEIGNANT')).status).toBe(200);
    expect(actes.actesRecus).toHaveBeenCalledWith(
      { page: 2, limit: 10 },
      expect.objectContaining({ id: 'u-1' }),
    );
    expect((await appel(`/actes-recus/${ID}`, 'ETUDIANT')).status).toBe(200);
    expect(actes.acteRecu).toHaveBeenCalledWith(ID, expect.objectContaining({ roles: ['ETUDIANT'] }));
    expect((await appel('/actes-recus/pas-un-uuid', 'ETUDIANT')).status).toBe(400);
  });
});
