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
import { NotificationsModule } from '../notifications/notifications.module';
import { StorageModule } from '../storage/storage.module';
import { TravauxModule } from './travaux.module';
import { TravauxService } from './travaux.service';

/**
 * Câblage réel de `TravauxModule` (MB-01) : configuration injectée depuis
 * `configuration.ts`, gardes à rôles configurables, ordre des routes
 * (`devis-a-valider` avant `:id`) et validation des corps, à travers une vraie
 * application HTTP. Service métier simulé.
 */
describe('Routes /demandes-travaux (MB-01)', () => {
  const ID = '550e8400-e29b-41d4-a716-446655440000';
  const DEVIS_ID = '6ba7b810-9dad-41d1-80b4-00c04fd430c8';
  let app: INestApplication;
  let baseUrl: string;
  const travaux = {
    rolesTraitement: () => ['CHARGE_TRAVAUX'],
    rolesValidation: () => ['DAF'],
    signaler: jest.fn(),
    lister: jest.fn(),
    devisAValider: jest.fn(),
    detail: jest.fn(),
    constater: jest.fn(),
    soumettreDevis: jest.fn(),
    deciderDevis: jest.fn(),
    demarrer: jest.fn(),
    terminer: jest.fn(),
    cloturer: jest.fn(),
    annuler: jest.fn(),
    ajouterPiece: jest.fn(),
  };
  const mocks = Object.values(travaux).filter((f): f is jest.Mock => jest.isMockFunction(f));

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
        TravauxModule,
      ],
      providers: [
        { provide: APP_GUARD, useClass: AuthSimulee },
        { provide: APP_GUARD, useFactory: (r: Reflector) => new RolesGuard(r), inject: [Reflector] },
      ],
    })
      .overrideModule(StorageModule)
      .useModule(class StockageSimule {})
      .overrideModule(NotificationsModule)
      .useModule(class NotificationsSimule {})
      .overrideProvider(PrismaService)
      .useValue({})
      .overrideProvider(TravauxService)
      .useValue(travaux)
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
    for (const fn of mocks) fn.mockResolvedValue({ id: ID });
  });

  function appel(chemin: string, roles: string, init: RequestInit = {}) {
    return fetch(`${baseUrl}/api/v1/demandes-travaux${chemin}`, {
      ...init,
      headers: { 'content-type': 'application/json', 'x-roles': roles, ...(init.headers ?? {}) },
    });
  }
  const post = (chemin: string, roles: string, body: unknown) =>
    appel(chemin, roles, { method: 'POST', body: JSON.stringify(body) });

  const signalement = {
    emplacement: 'Bâtiment A, toilettes du 1er étage',
    corpsMetier: 'PLOMBERIE',
    description: 'Fuite sous le lavabo',
    urgent: true,
  };

  it('POST / : ouvert à tout compte authentifié (contrôle du personnel par le service)', async () => {
    expect((await post('', 'ENSEIGNANT', signalement)).status).toBe(201);
    expect(travaux.signaler).toHaveBeenCalledWith(
      signalement,
      expect.objectContaining({ roles: ['ENSEIGNANT'] }),
    );
  });

  it.each([
    ['corps de métier inconnu', { ...signalement, corpsMetier: 'JARDINAGE' }],
    ['description vide', { ...signalement, description: '  ' }],
    ['urgent non booléen', { ...signalement, urgent: 'oui' }],
    ['local non UUID', { ...signalement, localId: 'B1-S101' }],
    ['statut imposé', { ...signalement, statut: 'CLOTUREE' }],
  ])('POST / : 400 (%s)', async (_cas, body) => {
    expect((await post('', 'ENSEIGNANT', body)).status).toBe(400);
    expect(travaux.signaler).not.toHaveBeenCalled();
  });

  it('traitement réservé au chargé des travaux ; DAF et autres refusés', async () => {
    const corps = { version: 1, constat: 'Joint usé' };
    expect((await post(`/${ID}/constat`, 'CHARGE_TRAVAUX', corps)).status).toBe(200);
    expect(travaux.constater).toHaveBeenCalledWith(ID, corps, expect.anything());
    for (const roles of ['DAF', 'ADMIN', 'ENSEIGNANT']) {
      expect((await post(`/${ID}/constat`, roles, corps)).status).toBe(403);
      expect((await post(`/${ID}/execution`, roles, { version: 1, ouvriers: ['A'] })).status).toBe(403);
      expect((await post(`/${ID}/rapport`, roles, { version: 1, rapport: 'r' })).status).toBe(403);
      expect((await post(`/${ID}/cloture`, roles, { version: 1 })).status).toBe(403);
    }
  });

  it('devis : lignes en texte décimal, validation des montants', async () => {
    const devis = { version: 2, lignes: [{ libelle: 'Robinet', quantite: '2', prixUnitaire: '85000.50' }] };
    expect((await post(`/${ID}/devis`, 'CHARGE_TRAVAUX', devis)).status).toBe(201);
    expect(travaux.soumettreDevis).toHaveBeenCalledWith(ID, devis, expect.anything());
    for (const lignes of [
      [],
      [{ libelle: 'x', quantite: 2, prixUnitaire: '1' }],
      [{ libelle: 'x', quantite: '1', prixUnitaire: '-5' }],
      [{ libelle: 'x', quantite: '1', prixUnitaire: '1.234' }],
    ]) {
      expect((await post(`/${ID}/devis`, 'CHARGE_TRAVAUX', { version: 2, lignes })).status).toBe(400);
    }
  });

  it('décision : DAF seulement, motif exigé pour un refus ; liste des devis avant /:id', async () => {
    const chemin = `/${ID}/devis/${DEVIS_ID}/decision`;
    expect((await post(chemin, 'DAF', { version: 3, decision: 'VALIDE' })).status).toBe(200);
    expect(travaux.deciderDevis).toHaveBeenCalledWith(
      ID,
      DEVIS_ID,
      { version: 3, decision: 'VALIDE' },
      expect.anything(),
    );
    expect((await post(chemin, 'DAF', { version: 3, decision: 'REFUSE' })).status).toBe(400);
    expect((await post(chemin, 'CHARGE_TRAVAUX', { version: 3, decision: 'VALIDE' })).status).toBe(403);
    expect((await appel('/devis-a-valider?page=1&limit=5', 'DAF')).status).toBe(200);
    expect(travaux.devisAValider).toHaveBeenCalledWith({ page: 1, limit: 5 });
    expect(travaux.detail).not.toHaveBeenCalled();
    expect((await appel('/devis-a-valider', 'CHARGE_TRAVAUX')).status).toBe(403);
  });

  it('lecture, annulation et pièces : déléguées au service ; UUID et types validés', async () => {
    expect((await appel(`?localId=${ID}&urgent=true&statut=SIGNALEE`, 'ENSEIGNANT')).status).toBe(200);
    expect(travaux.lister).toHaveBeenCalledWith(
      { localId: ID, urgent: 'true', statut: 'SIGNALEE', page: 1, limit: 20 },
      expect.anything(),
    );
    expect((await appel(`/${ID}`, 'ENSEIGNANT')).status).toBe(200);
    expect((await appel('/pas-un-uuid', 'DAF')).status).toBe(400);
    expect((await post(`/${ID}/annulation`, 'ENSEIGNANT', { version: 1, motif: 'Réparé' })).status).toBe(200);
    expect((await post(`/${ID}/pieces`, 'ENSEIGNANT', { fichierId: ID, type: 'PHOTO' })).status).toBe(201);
    expect((await post(`/${ID}/pieces`, 'ENSEIGNANT', { fichierId: ID, type: 'SELFIE' })).status).toBe(400);
    expect((await post(`/${ID}/execution`, 'CHARGE_TRAVAUX', { version: 1, ouvriers: [] })).status).toBe(400);
  });
});
