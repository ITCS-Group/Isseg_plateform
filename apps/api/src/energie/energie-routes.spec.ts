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
import { EnergieModule } from './energie.module';
import { EnergieService } from './energie.service';

/**
 * Câblage réel de `EnergieModule` (MB-02) : configuration injectée depuis
 * `configuration.ts`, gardes à rôles configurables et validation des corps,
 * à travers une vraie application HTTP. Service métier simulé.
 */
describe('Routes /groupes-electrogenes et /coupures-courant (MB-02)', () => {
  const ID = '550e8400-e29b-41d4-a716-446655440000';
  const RELEVE_ID = '6ba7b810-9dad-41d1-80b4-00c04fd430c8';
  let app: INestApplication;
  let baseUrl: string;
  const energie = {
    rolesSaisie: () => ['CHARGE_TRAVAUX'],
    rolesGestion: () => ['ADMIN', 'CHARGE_TRAVAUX'],
    rolesLecteurs: () => ['CHARGE_TRAVAUX', 'ADMIN', 'DAF', 'DIRECTEUR_GENERAL'],
    listerGroupes: jest.fn(),
    creerGroupe: jest.fn(),
    detailGroupe: jest.fn(),
    modifierGroupe: jest.fn(),
    listerReleves: jest.fn(),
    saisirReleve: jest.fn(),
    annulerReleve: jest.fn(),
    bilan: jest.fn(),
    listerCoupures: jest.fn(),
    declarerCoupure: jest.fn(),
    terminerCoupure: jest.fn(),
    annulerCoupure: jest.fn(),
  };
  const mocks = Object.values(energie).filter((f): f is jest.Mock => jest.isMockFunction(f));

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
        EnergieModule,
      ],
      providers: [
        { provide: APP_GUARD, useClass: AuthSimulee },
        { provide: APP_GUARD, useFactory: (r: Reflector) => new RolesGuard(r), inject: [Reflector] },
      ],
    })
      .overrideModule(NotificationsModule)
      .useModule(class NotificationsSimule {})
      .overrideProvider(PrismaService)
      .useValue({})
      .overrideProvider(EnergieService)
      .useValue(energie)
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
    return fetch(`${baseUrl}/api/v1${chemin}`, {
      ...init,
      headers: { 'content-type': 'application/json', 'x-roles': roles, ...(init.headers ?? {}) },
    });
  }
  const envoyer = (methode: string, chemin: string, roles: string, body: unknown) =>
    appel(chemin, roles, { method: methode, body: JSON.stringify(body) });

  const groupe = {
    code: 'ge-01',
    libelle: 'Groupe du bâtiment A',
    capaciteLitres: '500',
    seuilAlerteLitres: '100',
  };

  it('groupes : création par la gestion, code mis en majuscules ; lecture par les lecteurs seulement', async () => {
    expect((await envoyer('POST', '/groupes-electrogenes', 'ADMIN', groupe)).status).toBe(201);
    expect(energie.creerGroupe).toHaveBeenCalledWith(
      { ...groupe, code: 'GE-01' },
      expect.objectContaining({ roles: ['ADMIN'] }),
    );
    expect((await envoyer('POST', '/groupes-electrogenes', 'DAF', groupe)).status).toBe(403);
    expect((await appel('/groupes-electrogenes?actif=true', 'DAF')).status).toBe(200);
    expect(energie.listerGroupes).toHaveBeenCalledWith({ actif: 'true', page: 1, limit: 20 });
    expect((await appel('/groupes-electrogenes', 'ENSEIGNANT')).status).toBe(403);
    expect((await appel(`/groupes-electrogenes/${ID}`, 'DIRECTEUR_GENERAL')).status).toBe(200);
    expect((await appel('/groupes-electrogenes/pas-un-uuid', 'DAF')).status).toBe(400);
  });

  it.each([
    ['capacité numérique', { ...groupe, capaciteLitres: 500 }],
    ['capacité négative', { ...groupe, capaciteLitres: '-5' }],
    ['trois décimales', { ...groupe, seuilAlerteLitres: '10.125' }],
    ['code invalide', { ...groupe, code: 'GE 01' }],
    ['champ imposé', { ...groupe, alerteActive: true }],
  ])('POST /groupes-electrogenes : 400 (%s)', async (_cas, body) => {
    expect((await envoyer('POST', '/groupes-electrogenes', 'ADMIN', body)).status).toBe(400);
    expect(energie.creerGroupe).not.toHaveBeenCalled();
  });

  it('PATCH groupe : version exigée, seuil remis à null accepté, actif booléen strict', async () => {
    const chemin = `/groupes-electrogenes/${ID}`;
    expect(
      (await envoyer('PATCH', chemin, 'CHARGE_TRAVAUX', { version: 2, seuilAlerteLitres: null })).status,
    ).toBe(200);
    expect(energie.modifierGroupe).toHaveBeenCalledWith(
      ID,
      { version: 2, seuilAlerteLitres: null },
      expect.anything(),
    );
    expect((await envoyer('PATCH', chemin, 'ADMIN', { libelle: 'x' })).status).toBe(400);
    expect((await envoyer('PATCH', chemin, 'ADMIN', { version: 2, actif: 'non' })).status).toBe(400);
    expect((await envoyer('PATCH', chemin, 'DAF', { version: 2, libelle: 'x' })).status).toBe(403);
  });

  it('relevés : saisie par le chargé des travaux, quantité exigée pour une livraison', async () => {
    const chemin = `/groupes-electrogenes/${ID}/releves`;
    const niveau = { type: 'NIVEAU', releveLe: '2026-12-24T08:00:00Z', niveauLitres: '320' };
    expect((await envoyer('POST', chemin, 'CHARGE_TRAVAUX', niveau)).status).toBe(201);
    expect(energie.saisirReleve).toHaveBeenCalledWith(ID, niveau, expect.anything());
    const livraison = { ...niveau, type: 'APPROVISIONNEMENT', quantiteLitres: '200', montant: '2400000' };
    expect((await envoyer('POST', chemin, 'CHARGE_TRAVAUX', livraison)).status).toBe(201);
    const { quantiteLitres: _q, ...sansQuantite } = livraison;
    expect((await envoyer('POST', chemin, 'CHARGE_TRAVAUX', sansQuantite)).status).toBe(400);
    expect(
      (await envoyer('POST', chemin, 'CHARGE_TRAVAUX', { ...niveau, releveLe: '24/12/2026' })).status,
    ).toBe(400);
    expect((await envoyer('POST', chemin, 'CHARGE_TRAVAUX', { ...niveau, type: 'VIDANGE' })).status).toBe(
      400,
    );
    for (const roles of ['DAF', 'ADMIN', 'DIRECTEUR_GENERAL']) {
      expect((await envoyer('POST', chemin, roles, niveau)).status).toBe(403);
    }
    expect((await appel(`${chemin}?type=APPROVISIONNEMENT&inclureAnnules=true`, 'DAF')).status).toBe(200);
    expect(energie.listerReleves).toHaveBeenCalledWith(ID, {
      type: 'APPROVISIONNEMENT',
      inclureAnnules: 'true',
      page: 1,
      limit: 20,
    });
  });

  it('annulation d’un relevé : motif exigé, 200 ; bilan : période exigée', async () => {
    const chemin = `/groupes-electrogenes/${ID}/releves/${RELEVE_ID}/annulation`;
    expect((await envoyer('POST', chemin, 'CHARGE_TRAVAUX', { motif: 'Erreur de jauge' })).status).toBe(200);
    expect(energie.annulerReleve).toHaveBeenCalledWith(
      ID,
      RELEVE_ID,
      { motif: 'Erreur de jauge' },
      expect.anything(),
    );
    expect((await envoyer('POST', chemin, 'CHARGE_TRAVAUX', { motif: '  ' })).status).toBe(400);
    expect((await appel(`/groupes-electrogenes/${ID}/bilan`, 'DAF')).status).toBe(400);
    const bilan = `/groupes-electrogenes/${ID}/bilan?du=2026-12-01T00:00:00Z&au=2026-12-31T23:59:59Z`;
    expect((await appel(bilan, 'DAF')).status).toBe(200);
  });

  it('coupures : déclaration et fin par la saisie, lecture par les lecteurs', async () => {
    const coupure = { debut: '2026-12-24T13:05:00Z', groupeId: ID, groupeDemarre: true };
    expect((await envoyer('POST', '/coupures-courant', 'CHARGE_TRAVAUX', coupure)).status).toBe(201);
    expect(energie.declarerCoupure).toHaveBeenCalledWith(coupure, expect.anything());
    expect(
      (await envoyer('POST', '/coupures-courant', 'CHARGE_TRAVAUX', { debut: coupure.debut })).status,
    ).toBe(400);
    expect(
      (await envoyer('POST', '/coupures-courant', 'CHARGE_TRAVAUX', { ...coupure, groupeDemarre: 'oui' }))
        .status,
    ).toBe(400);
    expect((await envoyer('POST', '/coupures-courant', 'DAF', coupure)).status).toBe(403);
    const fin = { version: 1, fin: '2026-12-24T15:20:00Z' };
    expect((await envoyer('POST', `/coupures-courant/${ID}/fin`, 'CHARGE_TRAVAUX', fin)).status).toBe(200);
    expect(
      (await envoyer('POST', `/coupures-courant/${ID}/fin`, 'CHARGE_TRAVAUX', { fin: fin.fin })).status,
    ).toBe(400);
    const annulation = { version: 2, motif: 'Doublon' };
    expect(
      (await envoyer('POST', `/coupures-courant/${ID}/annulation`, 'CHARGE_TRAVAUX', annulation)).status,
    ).toBe(200);
    expect((await appel('/coupures-courant?enCours=true', 'DIRECTEUR_GENERAL')).status).toBe(200);
    expect(energie.listerCoupures).toHaveBeenCalledWith({ enCours: 'true', page: 1, limit: 20 });
    expect((await appel('/coupures-courant', 'ENSEIGNANT')).status).toBe(403);
  });
});
