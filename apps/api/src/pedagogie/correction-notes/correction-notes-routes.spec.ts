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
import { NotificationsService } from '../../notifications/notifications.service';
import { CorrectionNotesModule } from './correction-notes.module';
import { CorrectionNotesService } from './correction-notes.service';

/**
 * Câblage réel de `CorrectionNotesModule` (N-06) : configuration injectée
 * depuis `configuration.ts`, gardes à rôles configurables, ordre des routes
 * (`a-decider` avant `:id`) et validation des corps, à travers une vraie
 * application HTTP. Le service métier et Prisma sont simulés.
 */
describe('Routes /corrections-notes (N-06)', () => {
  const LOT_ID = '550e8400-e29b-41d4-a716-446655440000';
  const CORRECTION_ID = '6ba7b810-9dad-41d1-80b4-00c04fd430c8';
  const NOTE_ID = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
  let app: INestApplication;
  let baseUrl: string;
  const corrections = {
    demander: jest.fn(),
    decider: jest.fn(),
    findADecider: jest.fn(),
    findByLot: jest.fn(),
    findOne: jest.fn(),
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
        CorrectionNotesModule,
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
      .overrideProvider(CorrectionNotesService)
      .useValue(corrections)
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
    for (const fn of Object.values(corrections)) fn.mockResolvedValue({ id: CORRECTION_ID });
  });

  function appel(chemin: string, roles: string, init: RequestInit = {}) {
    return fetch(`${baseUrl}/api/v1/corrections-notes${chemin}`, {
      ...init,
      headers: { 'content-type': 'application/json', 'x-roles': roles, ...(init.headers ?? {}) },
    });
  }

  const demande = {
    lotId: LOT_ID,
    motif: 'Erreur de report',
    reclamationId: '9b2f6c1e-4d3a-4f5b-8c7d-0e1f2a3b4c5d',
    lignes: [{ noteEtudiantId: NOTE_ID, nouvelleValeur: 12.5 }],
  };

  it('POST / : 201 pour ENSEIGNANT et CHEF_SECTION, délégation au service', async () => {
    const res = await appel('', 'ENSEIGNANT', { method: 'POST', body: JSON.stringify(demande) });
    expect(res.status).toBe(201);
    expect(corrections.demander).toHaveBeenCalledWith(
      demande,
      expect.objectContaining({ roles: ['ENSEIGNANT'] }),
    );
    expect((await appel('', 'CHEF_SECTION', { method: 'POST', body: JSON.stringify(demande) })).status).toBe(
      201,
    );
  });

  it('POST / : 403 pour ADMIN et DIRECTEUR_GENERAL (rôles de demande par défaut seulement)', async () => {
    const body = JSON.stringify(demande);
    expect((await appel('', 'ADMIN', { method: 'POST', body })).status).toBe(403);
    expect((await appel('', 'DIRECTEUR_GENERAL', { method: 'POST', body })).status).toBe(403);
    expect(corrections.demander).not.toHaveBeenCalled();
  });

  it.each([
    ['sans ligne', { ...demande, lignes: [] }],
    ['motif vide', { ...demande, motif: '   ' }],
    ['valeur négative', { ...demande, lignes: [{ noteEtudiantId: NOTE_ID, nouvelleValeur: -1 }] }],
    ['note non UUID', { ...demande, lignes: [{ noteEtudiantId: 'abc', nouvelleValeur: 10 }] }],
    ['réclamation non UUID', { ...demande, reclamationId: 'REC-12' }],
    ['champ inconnu', { ...demande, statut: 'APPROUVEE' }],
  ])('POST / : 400 (%s)', async (_cas, body) => {
    const res = await appel('', 'ENSEIGNANT', { method: 'POST', body: JSON.stringify(body) });
    expect(res.status).toBe(400);
    expect(corrections.demander).not.toHaveBeenCalled();
  });

  it('GET /a-decider atteint la liste à décider (et non GET /:id), réservée au DG par défaut', async () => {
    const res = await appel('/a-decider?page=1&limit=20', 'DIRECTEUR_GENERAL');
    expect(res.status).toBe(200);
    expect(corrections.findADecider).toHaveBeenCalledWith({ page: 1, limit: 20 }, expect.anything());
    expect(corrections.findOne).not.toHaveBeenCalled();
    expect((await appel('/a-decider', 'ADMIN')).status).toBe(403);
    expect((await appel('/a-decider', 'ENSEIGNANT')).status).toBe(403);
  });

  it('GET /?lotId= : rôles du dépôt admis, ETUDIANT refusé, lotId obligatoire', async () => {
    expect((await appel(`?lotId=${LOT_ID}&page=1&limit=10`, 'SCOLARITE')).status).toBe(200);
    expect(corrections.findByLot).toHaveBeenCalledWith(
      { lotId: LOT_ID, page: 1, limit: 10 },
      expect.objectContaining({ roles: ['SCOLARITE'] }),
    );
    expect((await appel(`?lotId=${LOT_ID}`, 'CHEF_DEPARTEMENT')).status).toBe(200);
    expect((await appel(`?lotId=${LOT_ID}`, 'ETUDIANT')).status).toBe(403);
    expect((await appel('', 'SCOLARITE')).status).toBe(400);
  });

  it('GET /:id : lecteurs admis, ETUDIANT refusé, identifiant non UUID refusé', async () => {
    expect((await appel(`/${CORRECTION_ID}`, 'SECRETAIRE_DEPARTEMENT')).status).toBe(200);
    expect((await appel(`/${CORRECTION_ID}`, 'DIRECTEUR_GENERAL')).status).toBe(200);
    expect((await appel(`/${CORRECTION_ID}`, 'ETUDIANT')).status).toBe(403);
    expect((await appel('/pas-un-uuid', 'ENSEIGNANT')).status).toBe(400);
  });

  it('POST /:id/decision : 200 pour le DG, délégation au service', async () => {
    const res = await appel(`/${CORRECTION_ID}/decision`, 'DIRECTEUR_GENERAL', {
      method: 'POST',
      body: JSON.stringify({ decision: 'APPROUVEE', version: 1 }),
    });
    expect(res.status).toBe(200);
    expect(corrections.decider).toHaveBeenCalledWith(
      CORRECTION_ID,
      { decision: 'APPROUVEE', version: 1 },
      expect.objectContaining({ roles: ['DIRECTEUR_GENERAL'] }),
    );
  });

  it('POST /:id/decision : 400 pour un refus sans motif ou une décision inconnue', async () => {
    const decision = (body: unknown) =>
      appel(`/${CORRECTION_ID}/decision`, 'DIRECTEUR_GENERAL', {
        method: 'POST',
        body: JSON.stringify(body),
      });
    expect((await decision({ decision: 'REFUSEE', version: 1 })).status).toBe(400);
    expect((await decision({ decision: 'EN_ATTENTE', version: 1 })).status).toBe(400);
    expect((await decision({ decision: 'APPROUVEE' })).status).toBe(400);
    expect(corrections.decider).not.toHaveBeenCalled();
  });

  it('POST /:id/decision : 403 pour ADMIN, DGA_ETUDES et le demandeur ENSEIGNANT', async () => {
    const body = JSON.stringify({ decision: 'APPROUVEE', version: 1 });
    for (const roles of ['ADMIN', 'DGA_ETUDES', 'ENSEIGNANT']) {
      expect((await appel(`/${CORRECTION_ID}/decision`, roles, { method: 'POST', body })).status).toBe(403);
    }
    expect(corrections.decider).not.toHaveBeenCalled();
  });
});
