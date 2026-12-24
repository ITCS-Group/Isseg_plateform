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
import { CircuitsModule } from '../../circuits/circuits.module';
import { AuditModule } from '../../common/audit/audit.module';
import configuration from '../../config/configuration';
import { PrismaModule } from '../../database/prisma/prisma.module';
import { PrismaService } from '../../database/prisma/prisma.service';
import { NotificationsModule } from '../../notifications/notifications.module';
import { StorageModule } from '../../storage/storage.module';
import { CongesModule } from './conges.module';
import { CongesService } from './conges.service';

/**
 * Câblage réel de `CongesModule` (S-06) : configuration injectée depuis
 * `configuration.ts`, gardes à rôles configurables, route `miens` réservée
 * à l'étudiant et placée avant `:id`, validation des corps. Service simulé.
 */
describe('Routes /conges-academiques (S-06)', () => {
  const ID = '550e8400-e29b-41d4-a716-446655440000';
  let app: INestApplication;
  let baseUrl: string;
  const conges = {
    rolesSaisie: () => ['SCOLARITE'],
    rolesLecture: () => ['ADMIN', 'SCOLARITE', 'DGA_ETUDES', 'DIRECTEUR_GENERAL'],
    creer: jest.fn(),
    lister: jest.fn(),
    miens: jest.fn(),
    detail: jest.fn(),
    modifier: jest.fn(),
    ajouterPiece: jest.fn(),
    soumettre: jest.fn(),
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
        CongesModule,
      ],
      providers: [
        { provide: APP_GUARD, useClass: AuthSimulee },
        { provide: APP_GUARD, useFactory: (r: Reflector) => new RolesGuard(r), inject: [Reflector] },
      ],
    })
      .overrideModule(CircuitsModule)
      .useModule(class CircuitsSimule {})
      .overrideModule(StorageModule)
      .useModule(class StockageSimule {})
      .overrideModule(NotificationsModule)
      .useModule(class NotificationsSimulees {})
      .overrideProvider(PrismaService)
      .useValue({})
      .overrideProvider(CongesService)
      .useValue(conges)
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
    for (const fn of Object.values(conges)) {
      if (jest.isMockFunction(fn)) fn.mockResolvedValue({ id: ID });
    }
  });

  function appel(chemin: string, roles: string, init: RequestInit = {}) {
    return fetch(`${baseUrl}/api/v1/conges-academiques${chemin}`, {
      ...init,
      headers: { 'content-type': 'application/json', 'x-roles': roles, ...(init.headers ?? {}) },
    });
  }

  const DEMANDE = {
    matricule: 'ISSEG-2026-0042',
    motif: 'maladie',
    justification: '  Hospitalisation prolongée  ',
    dateDebut: '2027-01-15',
    dateFin: '2027-07-14',
  };

  it('POST / : 201 pour la Scolarité (motif mis en majuscules, exposé nettoyé) ; 403 sinon', async () => {
    const res = await appel('', 'SCOLARITE', { method: 'POST', body: JSON.stringify(DEMANDE) });
    expect(res.status).toBe(201);
    expect(conges.creer).toHaveBeenCalledWith(
      { ...DEMANDE, motif: 'MALADIE', justification: 'Hospitalisation prolongée' },
      expect.objectContaining({ roles: ['SCOLARITE'] }),
    );
    for (const roles of ['DIRECTEUR_GENERAL', 'ETUDIANT', 'ADMIN']) {
      expect((await appel('', roles, { method: 'POST', body: JSON.stringify(DEMANDE) })).status).toBe(403);
    }
  });

  it.each([
    ['date mal formée', { ...DEMANDE, dateDebut: '15/01/2027' }],
    ['exposé vide', { ...DEMANDE, justification: '   ' }],
    ['champ inconnu', { ...DEMANDE, statut: 'ACCORDE' }],
    ['matricule absent', { ...DEMANDE, matricule: undefined }],
  ])('POST / : 400 (%s)', async (_cas, body) => {
    const res = await appel('', 'SCOLARITE', { method: 'POST', body: JSON.stringify(body) });
    expect(res.status).toBe(400);
    expect(conges.creer).not.toHaveBeenCalled();
  });

  it('GET / : rôles de lecture, filtres validés ; ETUDIANT et ENSEIGNANT refusés', async () => {
    expect(
      (await appel(`?statut=ACCORDE&etudiantId=${ID}&page=1&limit=10`, 'DIRECTEUR_GENERAL')).status,
    ).toBe(200);
    expect(conges.lister).toHaveBeenCalledWith({ statut: 'ACCORDE', etudiantId: ID, page: 1, limit: 10 });
    expect((await appel('?statut=VALIDE', 'SCOLARITE')).status).toBe(400);
    for (const roles of ['ETUDIANT', 'ENSEIGNANT']) {
      expect((await appel('', roles)).status).toBe(403);
    }
  });

  it('GET /miens : étudiant seulement, sans passer par /:id', async () => {
    expect((await appel('/miens', 'ETUDIANT')).status).toBe(200);
    expect(conges.miens).toHaveBeenCalled();
    expect(conges.detail).not.toHaveBeenCalled();
    expect((await appel('/miens', 'SCOLARITE')).status).toBe(403);
  });

  it('GET /:id : tout compte connecté, contrôle par le service ; identifiant non UUID → 400', async () => {
    expect((await appel(`/${ID}`, 'ETUDIANT')).status).toBe(200);
    expect(conges.detail).toHaveBeenCalledWith(ID, expect.objectContaining({ roles: ['ETUDIANT'] }));
    expect((await appel('/abc', 'SCOLARITE')).status).toBe(400);
  });

  it('PATCH, pièces, soumission et annulation : Scolarité seulement, version exigée', async () => {
    expect(
      (
        await appel(`/${ID}`, 'SCOLARITE', {
          method: 'PATCH',
          body: JSON.stringify({ version: 1, motif: 'voyage' }),
        })
      ).status,
    ).toBe(200);
    expect(conges.modifier).toHaveBeenCalledWith(ID, { version: 1, motif: 'VOYAGE' }, expect.anything());
    expect(
      (await appel(`/${ID}/pieces`, 'SCOLARITE', { method: 'POST', body: JSON.stringify({ fichierId: ID }) }))
        .status,
    ).toBe(201);
    expect(
      (
        await appel(`/${ID}/soumission`, 'SCOLARITE', {
          method: 'POST',
          body: JSON.stringify({ version: 2 }),
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await appel(`/${ID}/annulation`, 'SCOLARITE', {
          method: 'POST',
          body: JSON.stringify({ version: 3, motif: 'Erreur de saisie' }),
        })
      ).status,
    ).toBe(200);
    expect(
      (await appel(`/${ID}/soumission`, 'SCOLARITE', { method: 'POST', body: JSON.stringify({}) })).status,
    ).toBe(400);
    expect(
      (
        await appel(`/${ID}/soumission`, 'DIRECTEUR_GENERAL', {
          method: 'POST',
          body: JSON.stringify({ version: 1 }),
        })
      ).status,
    ).toBe(403);
    expect(conges.soumettre).toHaveBeenCalledTimes(1);
  });
});
