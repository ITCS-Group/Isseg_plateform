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
import { DocumentsModule } from '../documents/documents.module';
import { StorageModule } from '../storage/storage.module';
import { CourrierModule } from './courrier.module';
import { CourrierService } from './courrier.service';

/**
 * Câblage réel de `CourrierModule` (C-01) : configuration injectée depuis
 * `configuration.ts`, gardes à rôles configurables, ordre des routes
 * (`rubriques` avant `:id`) et validation des corps, à travers une vraie
 * application HTTP. Service métier simulé.
 */
describe('Routes /courriers (C-01)', () => {
  const ID = '550e8400-e29b-41d4-a716-446655440000';
  let app: INestApplication;
  let baseUrl: string;
  const courrier = {
    rolesEcriture: jest.fn(),
    rolesLecture: jest.fn(),
    rubriques: jest.fn(),
    creer: jest.fn(),
    lister: jest.fn(),
    detail: jest.fn(),
    corriger: jest.fn(),
    annuler: jest.fn(),
    ajouterPiece: jest.fn(),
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
      .overrideProvider(PrismaService)
      .useValue({})
      .overrideProvider(CourrierService)
      .useValue(courrier)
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
    courrier.rolesEcriture.mockReturnValue(['SECRETARIAT_CENTRAL']);
    courrier.rolesLecture.mockReturnValue(['SECRETARIAT_CENTRAL', 'DIRECTEUR_GENERAL']);
    courrier.rubriques.mockReturnValue({ rubriques: ['CIRCULAIRE'] });
    for (const fn of [
      courrier.creer,
      courrier.lister,
      courrier.detail,
      courrier.corriger,
      courrier.annuler,
      courrier.ajouterPiece,
    ]) {
      fn.mockResolvedValue({ id: ID });
    }
  });

  function appel(chemin: string, roles: string, init: RequestInit = {}) {
    return fetch(`${baseUrl}/api/v1/courriers${chemin}`, {
      ...init,
      headers: { 'content-type': 'application/json', 'x-roles': roles, ...(init.headers ?? {}) },
    });
  }

  const arrivee = {
    registre: 'ARRIVEE',
    rubrique: 'CORRESPONDANCE',
    objet: 'Demande de stage',
    correspondant: 'Lycée de Kaloum',
    numeroOrigine: '125/LK/2026',
    dateCourrier: '2026-12-20',
  };

  it('POST / : 201 pour le Secrétariat central, délégation au service', async () => {
    const res = await appel('', 'SECRETARIAT_CENTRAL', { method: 'POST', body: JSON.stringify(arrivee) });
    expect(res.status).toBe(201);
    expect(courrier.creer).toHaveBeenCalledWith(
      arrivee,
      expect.objectContaining({ roles: ['SECRETARIAT_CENTRAL'] }),
    );
  });

  it('écriture refusée (403) aux lecteurs et aux autres rôles, ADMIN compris', async () => {
    const body = JSON.stringify(arrivee);
    for (const roles of ['DIRECTEUR_GENERAL', 'ADMIN', 'SCOLARITE']) {
      expect((await appel('', roles, { method: 'POST', body })).status).toBe(403);
      expect(
        (await appel(`/${ID}`, roles, { method: 'PATCH', body: JSON.stringify({ version: 1, motif: 'm' }) }))
          .status,
      ).toBe(403);
      expect(
        (
          await appel(`/${ID}/annulation`, roles, {
            method: 'POST',
            body: JSON.stringify({ version: 1, motif: 'm' }),
          })
        ).status,
      ).toBe(403);
    }
    expect(courrier.creer).not.toHaveBeenCalled();
  });

  it.each([
    ['registre inconnu', { ...arrivee, registre: 'INTERNE' }],
    ['rubrique mal formée', { ...arrivee, rubrique: 'note de service' }],
    ['objet vide', { ...arrivee, objet: '  ' }],
    ['date mal formée', { ...arrivee, dateCourrier: '20/12/2026' }],
    ['date impossible', { ...arrivee, dateCourrier: '2026-02-30' }],
    ['numéro saisi', { ...arrivee, numero: 'ARR-2026-00001' }],
  ])('POST / : 400 (%s)', async (_cas, body) => {
    const res = await appel('', 'SECRETARIAT_CENTRAL', { method: 'POST', body: JSON.stringify(body) });
    expect(res.status).toBe(400);
    expect(courrier.creer).not.toHaveBeenCalled();
  });

  it('lecture : DG et Secrétariat admis, ADMIN refusé ; rubriques avant /:id', async () => {
    expect(
      (await appel('?registre=ACTE&annee=2026&q=circulaire&page=1&limit=10', 'DIRECTEUR_GENERAL')).status,
    ).toBe(200);
    expect(courrier.lister).toHaveBeenCalledWith({
      registre: 'ACTE',
      annee: 2026,
      q: 'circulaire',
      page: 1,
      limit: 10,
    });
    expect((await appel('/rubriques', 'SECRETARIAT_CENTRAL')).status).toBe(200);
    expect(courrier.rubriques).toHaveBeenCalled();
    expect(courrier.detail).not.toHaveBeenCalled();
    expect((await appel(`/${ID}`, 'DIRECTEUR_GENERAL')).status).toBe(200);
    expect(courrier.detail).toHaveBeenCalledWith(ID);
    expect((await appel('', 'ADMIN')).status).toBe(403);
    expect((await appel('/pas-un-uuid', 'DIRECTEUR_GENERAL')).status).toBe(400);
  });

  it('PATCH /:id : correction déléguée ; null refusé pour l’objet, accepté pour l’observation', async () => {
    const corps = {
      version: 2,
      motif: 'Faute de frappe',
      objet: 'Demande de stage pédagogique',
      observations: null,
    };
    const res = await appel(`/${ID}`, 'SECRETARIAT_CENTRAL', {
      method: 'PATCH',
      body: JSON.stringify(corps),
    });
    expect(res.status).toBe(200);
    expect(courrier.corriger).toHaveBeenCalledWith(ID, corps, expect.anything());
    const nul = await appel(`/${ID}`, 'SECRETARIAT_CENTRAL', {
      method: 'PATCH',
      body: JSON.stringify({ version: 2, motif: 'm', objet: null }),
    });
    expect(nul.status).toBe(400);
    const sansMotif = await appel(`/${ID}`, 'SECRETARIAT_CENTRAL', {
      method: 'PATCH',
      body: JSON.stringify({ version: 2, objet: 'x' }),
    });
    expect(sansMotif.status).toBe(400);
  });

  it('POST /:id/annulation (200) et /:id/pieces (201)', async () => {
    const annulation = await appel(`/${ID}/annulation`, 'SECRETARIAT_CENTRAL', {
      method: 'POST',
      body: JSON.stringify({ version: 1, motif: 'Doublon' }),
    });
    expect(annulation.status).toBe(200);
    const piece = await appel(`/${ID}/pieces`, 'SECRETARIAT_CENTRAL', {
      method: 'POST',
      body: JSON.stringify({ fichierId: ID }),
    });
    expect(piece.status).toBe(201);
    expect(courrier.ajouterPiece).toHaveBeenCalledWith(ID, { fichierId: ID }, expect.anything());
    const invalide = await appel(`/${ID}/pieces`, 'SECRETARIAT_CENTRAL', {
      method: 'POST',
      body: JSON.stringify({ fichierId: 'abc' }),
    });
    expect(invalide.status).toBe(400);
  });
});
