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
import { NotificationsModule } from '../../notifications/notifications.module';
import { SignalementsModule } from './signalements.module';
import { SignalementsService } from './signalements.service';

/**
 * Câblage réel de `SignalementsModule` (S-09) : configuration injectée depuis
 * `configuration.ts`, gardes à rôles configurables, routes `mes-signalements`
 * réservées à l'étudiant et placées avant `:id`, validation des corps.
 * Service simulé.
 */
describe('Routes /signalements-scolarite (S-09)', () => {
  const ID = '550e8400-e29b-41d4-a716-446655440000';
  let app: INestApplication;
  let baseUrl: string;
  const signalements = {
    rolesInstruction: () => ['SCOLARITE'],
    rolesLecture: () => ['ADMIN', 'SCOLARITE'],
    creer: jest.fn(),
    creerPourMoi: jest.fn(),
    lister: jest.fn(),
    miens: jest.fn(),
    detail: jest.fn(),
    transmettre: jest.fn(),
    clore: jest.fn(),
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
        SignalementsModule,
      ],
      providers: [
        { provide: APP_GUARD, useClass: AuthSimulee },
        { provide: APP_GUARD, useFactory: (r: Reflector) => new RolesGuard(r), inject: [Reflector] },
      ],
    })
      .overrideModule(NotificationsModule)
      .useModule(class NotificationsSimulees {})
      .overrideProvider(PrismaService)
      .useValue({})
      .overrideProvider(SignalementsService)
      .useValue(signalements)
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
    for (const fn of Object.values(signalements)) {
      if (jest.isMockFunction(fn)) fn.mockResolvedValue({ id: ID });
    }
  });

  function appel(chemin: string, roles: string, init: RequestInit = {}) {
    return fetch(`${baseUrl}/api/v1/signalements-scolarite${chemin}`, {
      ...init,
      headers: { 'content-type': 'application/json', 'x-roles': roles, ...(init.headers ?? {}) },
    });
  }

  const ETAT_CIVIL = {
    type: 'etat_civil',
    champ: 'date_naissance',
    valeurConstatee: ' 2003-02-01 ',
    valeurAttendue: '2003-01-02',
    description: '  Date inversée sur le relevé  ',
  };

  it('POST / : 201 pour la Scolarité (codes en majuscules, textes nettoyés) ; 403 sinon', async () => {
    const body = { ...ETAT_CIVIL, matricule: 'ISSEG-1' };
    const res = await appel('', 'SCOLARITE', { method: 'POST', body: JSON.stringify(body) });
    expect(res.status).toBe(201);
    expect(signalements.creer).toHaveBeenCalledWith(
      {
        matricule: 'ISSEG-1',
        type: 'ETAT_CIVIL',
        champ: 'DATE_NAISSANCE',
        valeurConstatee: '2003-02-01',
        valeurAttendue: '2003-01-02',
        description: 'Date inversée sur le relevé',
      },
      expect.objectContaining({ roles: ['SCOLARITE'] }),
    );
    for (const roles of ['ADMIN', 'ETUDIANT']) {
      expect((await appel('', roles, { method: 'POST', body: JSON.stringify(body) })).status).toBe(403);
    }
  });

  it.each([
    ['type inconnu', { ...ETAT_CIVIL, type: 'LOGEMENT' }],
    ['exposé vide', { ...ETAT_CIVIL, description: '   ' }],
    ['champ inconnu du corps', { ...ETAT_CIVIL, statut: 'CLOS' }],
    ['matricule fourni', { ...ETAT_CIVIL, matricule: 'ISSEG-1' }],
  ])('POST /mes-signalements : 400 (%s)', async (_cas, body) => {
    const res = await appel('/mes-signalements', 'ETUDIANT', { method: 'POST', body: JSON.stringify(body) });
    expect(res.status).toBe(400);
    expect(signalements.creerPourMoi).not.toHaveBeenCalled();
  });

  it('POST /mes-signalements : étudiant seulement', async () => {
    const body = { type: 'BOURSE', description: 'Bourse non versée' };
    expect(
      (await appel('/mes-signalements', 'ETUDIANT', { method: 'POST', body: JSON.stringify(body) })).status,
    ).toBe(201);
    expect(signalements.creerPourMoi).toHaveBeenCalledWith(body, expect.objectContaining({ id: 'u-1' }));
    expect(
      (await appel('/mes-signalements', 'SCOLARITE', { method: 'POST', body: JSON.stringify(body) })).status,
    ).toBe(403);
  });

  it('GET / : ADMIN et SCOLARITE, filtres validés ; ETUDIANT refusé', async () => {
    expect((await appel(`?statut=OUVERT&type=BOURSE&etudiantId=${ID}&page=1&limit=10`, 'ADMIN')).status).toBe(
      200,
    );
    expect(signalements.lister).toHaveBeenCalledWith({
      statut: 'OUVERT',
      type: 'BOURSE',
      etudiantId: ID,
      page: 1,
      limit: 10,
    });
    expect((await appel('?statut=VALIDE', 'SCOLARITE')).status).toBe(400);
    expect((await appel('', 'ETUDIANT')).status).toBe(403);
  });

  it('GET /mes-signalements : étudiant seulement, sans passer par /:id', async () => {
    expect((await appel('/mes-signalements?type=ETAT_CIVIL', 'ETUDIANT')).status).toBe(200);
    expect(signalements.miens).toHaveBeenCalled();
    expect(signalements.detail).not.toHaveBeenCalled();
    expect((await appel('/mes-signalements', 'SCOLARITE')).status).toBe(403);
  });

  it('GET /:id : tout compte connecté, contrôle par le service ; identifiant non UUID → 400', async () => {
    expect((await appel(`/${ID}`, 'ETUDIANT')).status).toBe(200);
    expect(signalements.detail).toHaveBeenCalledWith(ID, expect.objectContaining({ roles: ['ETUDIANT'] }));
    expect((await appel('/abc', 'SCOLARITE')).status).toBe(400);
  });

  it('transmission et clôture : Scolarité seulement, version exigée, motif obligatoire', async () => {
    expect(
      (
        await appel(`/${ID}/transmission`, 'SCOLARITE', {
          method: 'POST',
          body: JSON.stringify({ version: 1, commentaire: ' Bordereau 12 ' }),
        })
      ).status,
    ).toBe(200);
    expect(signalements.transmettre).toHaveBeenCalledWith(
      ID,
      { version: 1, commentaire: 'Bordereau 12' },
      expect.anything(),
    );
    expect(
      (
        await appel(`/${ID}/cloture`, 'SCOLARITE', {
          method: 'POST',
          body: JSON.stringify({ version: 2, motif: 'Relevé corrigé' }),
        })
      ).status,
    ).toBe(200);
    expect(
      (await appel(`/${ID}/cloture`, 'SCOLARITE', { method: 'POST', body: JSON.stringify({ version: 2 }) }))
        .status,
    ).toBe(400);
    expect(
      (await appel(`/${ID}/transmission`, 'SCOLARITE', { method: 'POST', body: JSON.stringify({}) })).status,
    ).toBe(400);
    for (const roles of ['ADMIN', 'ETUDIANT']) {
      expect(
        (
          await appel(`/${ID}/cloture`, roles, {
            method: 'POST',
            body: JSON.stringify({ version: 1, motif: 'x' }),
          })
        ).status,
      ).toBe(403);
    }
    expect(signalements.clore).toHaveBeenCalledTimes(1);
    expect(signalements.transmettre).toHaveBeenCalledTimes(1);
  });
});
