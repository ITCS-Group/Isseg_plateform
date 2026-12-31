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
import { MarchesModule } from './marches.module';
import { MarchesService } from './marches.service';

/**
 * Câblage réel de `MarchesModule` (F-06) : configuration injectée depuis
 * `configuration.ts`, gardes à rôles configurables et validation des corps, à
 * travers une vraie application HTTP. Service métier simulé.
 */
describe('Routes /plans-passation et /marches (F-06)', () => {
  const ID = '550e8400-e29b-41d4-a716-446655440000';
  const LECTURE = ['DAF', 'CONTROLEUR_FINANCIER', 'DIRECTEUR_GENERAL', 'ADMIN'];
  let app: INestApplication;
  let baseUrl: string;
  const marches = {
    rolesGestion: () => ['RESPONSABLE_MARCHES'],
    rolesLecture: () => [...LECTURE, 'RESPONSABLE_MARCHES'],
    creerPlan: jest.fn(),
    listerPlans: jest.fn(),
    detailPlan: jest.fn(),
    modifierPlan: jest.fn(),
    ajouterLigne: jest.fn(),
    listerLignes: jest.fn(),
    modifierLigne: jest.fn(),
    creerMarche: jest.fn(),
    listerMarches: jest.fn(),
    retards: jest.fn(),
    alerter: jest.fn(),
    detail: jest.fn(),
    lancerPassation: jest.fn(),
    attribuer: jest.fn(),
    demarrerExecution: jest.fn(),
    receptionner: jest.fn(),
    liquider: jest.fn(),
    declarerInfructueux: jest.fn(),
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
        MarchesModule,
      ],
      providers: [
        { provide: APP_GUARD, useClass: AuthSimulee },
        { provide: APP_GUARD, useFactory: (r: Reflector) => new RolesGuard(r), inject: [Reflector] },
      ],
    })
      .overrideModule(NotificationsModule)
      .useModule(class NotificationsSimule {})
      .overrideProvider(PrismaService)
      .useValue({ auditLog: { create: jest.fn() } })
      .overrideProvider(MarchesService)
      .useValue(marches)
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
    for (const fn of Object.values(marches)) {
      if (jest.isMockFunction(fn)) fn.mockResolvedValue({ id: ID });
    }
  });

  function appel(chemin: string, roles: string, init: RequestInit = {}) {
    return fetch(`${baseUrl}/api/v1${chemin}`, {
      ...init,
      headers: { 'content-type': 'application/json', 'x-roles': roles, ...(init.headers ?? {}) },
    });
  }
  const envoyer = (methode: string, chemin: string, roles: string, body: unknown) =>
    appel(chemin, roles, { method: methode, body: JSON.stringify(body) });
  const post = (chemin: string, roles: string, body: unknown) => envoyer('POST', chemin, roles, body);

  const ligne = {
    objet: 'Matériel informatique',
    typeMarche: 'FOURNITURES',
    modePassation: 'Mode à confirmer',
    montantEstime: '150000000',
    dateLancementPrevue: '2027-02-01',
  };

  it('plans : création et modification par le responsable des marchés seulement', async () => {
    const plan = { exercice: 2027, intitule: 'PPM 2027' };
    expect((await post('/plans-passation', 'RESPONSABLE_MARCHES', plan)).status).toBe(201);
    expect(marches.creerPlan).toHaveBeenCalledWith(plan, expect.objectContaining({ id: 'u-1' }));
    for (const roles of LECTURE) {
      expect((await post('/plans-passation', roles, plan)).status).toBe(403);
    }
    expect(
      (
        await envoyer('PATCH', `/plans-passation/${ID}`, 'RESPONSABLE_MARCHES', {
          version: 1,
          observations: null,
        })
      ).status,
    ).toBe(200);
    expect(marches.modifierPlan).toHaveBeenCalledWith(
      ID,
      { version: 1, observations: null },
      expect.anything(),
    );
  });

  it.each([
    ['exercice hors bornes', { exercice: 1999, intitule: 'x' }],
    ['intitulé absent', { exercice: 2027 }],
    ['champ inconnu', { exercice: 2027, intitule: 'x', statut: 'ADOPTE' }],
  ])('POST /plans-passation : 400 (%s)', async (_cas, body) => {
    expect((await post('/plans-passation', 'RESPONSABLE_MARCHES', body)).status).toBe(400);
    expect(marches.creerPlan).not.toHaveBeenCalled();
  });

  it('lignes : ajout validé, lecture paginée', async () => {
    expect((await post(`/plans-passation/${ID}/lignes`, 'RESPONSABLE_MARCHES', ligne)).status).toBe(201);
    expect(marches.ajouterLigne).toHaveBeenCalledWith(ID, ligne, expect.anything());
    expect((await appel(`/plans-passation/${ID}/lignes?page=2&limit=10`, 'DAF')).status).toBe(200);
    expect(marches.listerLignes).toHaveBeenCalledWith(ID, { page: 2, limit: 10 });
    expect((await appel(`/plans-passation/${ID}/lignes`, 'ETUDIANT')).status).toBe(403);
  });

  it.each([
    ['montant flottant JSON', { ...ligne, montantEstime: 150000000 }],
    ['montant à trois décimales', { ...ligne, montantEstime: '1.123' }],
    ['date au mauvais format', { ...ligne, dateLancementPrevue: '01/02/2027' }],
    ['date impossible', { ...ligne, dateLancementPrevue: '2027-02-30' }],
    ['type absent', { ...ligne, typeMarche: undefined }],
    ['rang imposé', { ...ligne, numeroLigne: 3 }],
    ['clé d’idempotence non UUID', { ...ligne, cleIdempotence: 'abc' }],
  ])('POST /plans-passation/:id/lignes : 400 (%s)', async (_cas, body) => {
    expect((await post(`/plans-passation/${ID}/lignes`, 'RESPONSABLE_MARCHES', body)).status).toBe(400);
    expect(marches.ajouterLigne).not.toHaveBeenCalled();
  });

  it('PATCH ligne : version exigée, date effaçable', async () => {
    const chemin = `/plans-passation/${ID}/lignes/${ID}`;
    expect((await envoyer('PATCH', chemin, 'RESPONSABLE_MARCHES', { objet: 'x' })).status).toBe(400);
    const corps = { version: 2, dateLancementPrevue: null };
    expect((await envoyer('PATCH', chemin, 'RESPONSABLE_MARCHES', corps)).status).toBe(200);
    expect(marches.modifierLigne).toHaveBeenCalledWith(ID, ID, corps, expect.anything());
  });

  it('marchés : lecture, filtres et retards transmis ; autres rôles refusés', async () => {
    expect((await appel(`/marches?statut=EN_PASSATION&enRetard=true&exercice=2027`, 'ADMIN')).status).toBe(
      200,
    );
    expect(marches.listerMarches).toHaveBeenCalledWith({
      statut: 'EN_PASSATION',
      enRetard: true,
      exercice: 2027,
      page: 1,
      limit: 20,
    });
    expect((await appel('/marches/retards?limit=5', 'DIRECTEUR_GENERAL')).status).toBe(200);
    expect(marches.retards).toHaveBeenCalledWith({ page: 1, limit: 5 });
    expect((await appel(`/marches/${ID}`, 'CONTROLEUR_FINANCIER')).status).toBe(200);
    expect((await appel('/marches', 'AGENT_COMPTABLE')).status).toBe(403);
    expect((await appel('/marches?statut=INCONNU', 'DAF')).status).toBe(400);
    expect((await appel('/marches/pas-un-uuid', 'DAF')).status).toBe(400);
  });

  it('alertes : déclenchées par le responsable des marchés seulement', async () => {
    expect((await post('/marches/alertes', 'RESPONSABLE_MARCHES', {})).status).toBe(200);
    expect(marches.alerter).toHaveBeenCalledWith('u-1');
    expect((await post('/marches/alertes', 'DAF', {})).status).toBe(403);
  });

  it('transitions : responsable des marchés, version et motif exigés', async () => {
    expect((await post('/marches', 'RESPONSABLE_MARCHES', { ligneId: ID })).status).toBe(201);
    expect((await post(`/marches/${ID}/passation`, 'RESPONSABLE_MARCHES', { version: 1 })).status).toBe(200);
    expect((await post(`/marches/${ID}/passation`, 'RESPONSABLE_MARCHES', {})).status).toBe(400);
    const attribution = { version: 2, titulaire: 'Société X', montantAttribue: '140000000' };
    expect((await post(`/marches/${ID}/attribution`, 'RESPONSABLE_MARCHES', attribution)).status).toBe(200);
    expect(marches.attribuer).toHaveBeenCalledWith(ID, attribution, expect.anything());
    expect(
      (await post(`/marches/${ID}/attribution`, 'RESPONSABLE_MARCHES', { version: 2, titulaire: 'X' }))
        .status,
    ).toBe(400);
    expect(
      (await post(`/marches/${ID}/execution`, 'RESPONSABLE_MARCHES', { version: 3, engagementId: 'x' }))
        .status,
    ).toBe(400);
    expect((await post(`/marches/${ID}/reception`, 'RESPONSABLE_MARCHES', { version: 4 })).status).toBe(200);
    const liquidation = { version: 5, liquidationIds: [ID] };
    expect((await post(`/marches/${ID}/liquidation`, 'RESPONSABLE_MARCHES', liquidation)).status).toBe(200);
    expect(
      (
        await post(`/marches/${ID}/liquidation`, 'RESPONSABLE_MARCHES', {
          version: 5,
          liquidationIds: [ID, ID],
        })
      ).status,
    ).toBe(400);
    expect((await post(`/marches/${ID}/infructueux`, 'RESPONSABLE_MARCHES', { version: 2 })).status).toBe(
      400,
    );
    expect(
      (await post(`/marches/${ID}/annulation`, 'RESPONSABLE_MARCHES', { version: 2, motif: 'Budget retiré' }))
        .status,
    ).toBe(200);
    for (const roles of LECTURE) {
      expect((await post(`/marches/${ID}/passation`, roles, { version: 1 })).status).toBe(403);
    }
    expect(marches.lancerPassation).toHaveBeenCalledTimes(1);
  });
});
