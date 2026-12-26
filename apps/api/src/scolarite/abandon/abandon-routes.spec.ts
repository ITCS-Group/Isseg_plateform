import {
  CanActivate,
  ExecutionContext,
  INestApplication,
  ValidationPipe,
  VersioningType,
} from '@nestjs/common';
import { APP_GUARD, Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { RolesGuard } from '../../auth/guards/roles.guard';
import { lireConfigAbandon } from './abandon.config';
import { AbandonController } from './abandon.controller';
import { DemandeRepriseGuard, LectureAbandonGuard } from './abandon.guards';
import { AbandonService, ROLES_GESTION_ABANDON } from './abandon.service';

/**
 * Routes /abandons après S-07 : gardes configurables de la demande de
 * reprise et de la fiche, rôles statiques de la liste et du signalement,
 * route de décision directe retirée. Service métier simulé.
 */
describe('Routes /abandons (S-07)', () => {
  const ID = '550e8400-e29b-41d4-a716-446655440000';
  let app: INestApplication;
  let baseUrl: string;
  const config = lireConfigAbandon({});
  const admisDemande = [...config.rolesDemandeReprise, 'ETUDIANT'];
  const abandons = {
    rolesAdmisDemande: jest.fn(() => admisDemande),
    rolesAdmisLecture: jest.fn(() => [...new Set([...ROLES_GESTION_ABANDON, ...admisDemande])]),
    findAll: jest.fn(),
    findOne: jest.fn(),
    miens: jest.fn(),
    signaler: jest.fn(),
    demanderReprise: jest.fn(),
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
      controllers: [AbandonController],
      providers: [
        DemandeRepriseGuard,
        LectureAbandonGuard,
        { provide: AbandonService, useValue: abandons },
        { provide: APP_GUARD, useClass: AuthSimulee },
        { provide: APP_GUARD, useFactory: (r: Reflector) => new RolesGuard(r), inject: [Reflector] },
      ],
    }).compile();

    app = moduleRef.createNestApplication({ logger: false });
    app.setGlobalPrefix('api');
    app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.listen(0);
    baseUrl = (await app.getUrl()).replace('[::1]', 'localhost');
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    jest.clearAllMocks();
    for (const fn of [abandons.findAll, abandons.miens, abandons.findOne, abandons.signaler, abandons.demanderReprise]) {
      fn.mockResolvedValue({ id: ID });
    }
  });

  function appel(chemin: string, roles: string, init: RequestInit = {}) {
    return fetch(`${baseUrl}/api/v1/abandons${chemin}`, {
      ...init,
      headers: { 'content-type': 'application/json', 'x-roles': roles, ...(init.headers ?? {}) },
    });
  }

  it('demande de reprise : étudiant, Secrétariat central et Scolarité ; l’appelant est transmis', async () => {
    for (const role of ['ETUDIANT', 'SECRETARIAT_CENTRAL', 'SCOLARITE']) {
      expect((await appel(`/${ID}/demander-reprise`, role, { method: 'POST' })).status).toBe(200);
    }
    expect(abandons.demanderReprise).toHaveBeenCalledWith(
      ID,
      expect.objectContaining({ id: 'u-1', roles: ['ETUDIANT'] }),
    );
    expect((await appel(`/${ID}/demander-reprise`, 'ADMIN', { method: 'POST' })).status).toBe(403);
    expect((await appel(`/${ID}/demander-reprise`, 'DGA_ETUDES', { method: 'POST' })).status).toBe(403);
    expect((await appel('/pas-un-uuid/demander-reprise', 'ETUDIANT', { method: 'POST' })).status).toBe(400);
  });

  it('décision directe retirée : la route n’existe plus (404)', async () => {
    const res = await appel(`/${ID}/decider-reprise`, 'SCOLARITE', {
      method: 'POST',
      body: JSON.stringify({ decision: 'ACCORDEE' }),
    });
    expect(res.status).toBe(404);
  });

  it('fiche : gestion, rôles de demande et étudiant ; l’appelant est transmis au service', async () => {
    for (const role of ['ADMIN', 'SCOLARITE', 'SECRETARIAT_CENTRAL', 'ETUDIANT']) {
      expect((await appel(`/${ID}`, role)).status).toBe(200);
    }
    expect(abandons.findOne).toHaveBeenLastCalledWith(ID, expect.objectContaining({ roles: ['ETUDIANT'] }));
    expect((await appel(`/${ID}`, 'BIBLIOTHECAIRE')).status).toBe(403);
  });

  it('miens : étudiant seulement, et jamais prise pour un identifiant', async () => {
    expect((await appel('/miens', 'ETUDIANT')).status).toBe(200);
    expect(abandons.miens).toHaveBeenCalledTimes(1);
    expect(abandons.findOne).not.toHaveBeenCalled();
    expect((await appel('/miens', 'SCOLARITE')).status).toBe(403);
  });

  it('liste et signalement : Scolarité et ADMIN seulement', async () => {
    expect((await appel('/', 'SCOLARITE')).status).toBe(200);
    expect((await appel('/', 'ETUDIANT')).status).toBe(403);
    expect((await appel('/', 'SECRETARIAT_CENTRAL')).status).toBe(403);
    const corps = JSON.stringify({ etudiantId: ID, anneeId: ID });
    expect((await appel('/', 'ADMIN', { method: 'POST', body: corps })).status).toBe(201);
    expect((await appel('/', 'ETUDIANT', { method: 'POST', body: corps })).status).toBe(403);
  });
});
