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
import { StorageModule } from '../../storage/storage.module';
import { CourrierModule } from '../courrier.module';
import { CourrierService } from '../courrier.service';
import { ProjetsActesService } from './projets-actes.service';

/**
 * Câblage réel des routes des projets d'actes (C-03) : configuration injectée
 * depuis `configuration.ts`, gardes à rôles configurables, validation des
 * corps, à travers une vraie application HTTP. Services métier simulés.
 */
describe('Routes /projets-actes et /modeles-actes (C-03)', () => {
  const ID = '550e8400-e29b-41d4-a716-446655440000';
  let app: INestApplication;
  let baseUrl: string;
  const projets = {
    rolesRedaction: jest.fn(),
    rolesSignature: jest.fn(),
    rolesLecture: jest.fn(),
    listerModeles: jest.fn(),
    creerModele: jest.fn(),
    modifierModele: jest.fn(),
    creer: jest.fn(),
    lister: jest.fn(),
    detail: jest.fn(),
    revision: jest.fn(),
    reviser: jest.fn(),
    soumettre: jest.fn(),
    decider: jest.fn(),
    abandonner: jest.fn(),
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
      .useValue({ rolesEcriture: () => [], rolesLecture: () => [] })
      .overrideProvider(ProjetsActesService)
      .useValue(projets)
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
    projets.rolesRedaction.mockReturnValue(['SECRETARIAT_CENTRAL']);
    projets.rolesSignature.mockReturnValue(['DIRECTEUR_GENERAL']);
    projets.rolesLecture.mockReturnValue(['SECRETARIAT_CENTRAL', 'DIRECTEUR_GENERAL']);
    for (const fn of [
      projets.listerModeles,
      projets.creerModele,
      projets.modifierModele,
      projets.creer,
      projets.lister,
      projets.detail,
      projets.revision,
      projets.reviser,
      projets.soumettre,
      projets.decider,
      projets.abandonner,
    ]) {
      fn.mockResolvedValue({ id: ID });
    }
  });

  function appel(chemin: string, roles: string, init: RequestInit = {}) {
    return fetch(`${baseUrl}/api/v1${chemin}`, {
      ...init,
      headers: { 'content-type': 'application/json', 'x-roles': roles, ...(init.headers ?? {}) },
    });
  }
  const post = (chemin: string, roles: string, corps: unknown) =>
    appel(chemin, roles, { method: 'POST', body: JSON.stringify(corps) });

  it('rédaction réservée aux rôles de rédaction, ADMIN compris refusé', async () => {
    const corps = { modeleId: ID, objet: 'Calendrier des examens' };
    expect((await post('/projets-actes', 'SECRETARIAT_CENTRAL', corps)).status).toBe(201);
    expect(projets.creer).toHaveBeenCalledWith(
      corps,
      expect.objectContaining({ id: 'u-1', roles: ['SECRETARIAT_CENTRAL'] }),
    );
    expect((await post('/projets-actes', 'ADMIN', corps)).status).toBe(403);
    expect((await post('/projets-actes', 'DIRECTEUR_GENERAL', corps)).status).toBe(403);
  });

  it('décision réservée aux rôles de signature', async () => {
    const corps = { version: 2, decision: 'SIGNER', revision: 1 };
    expect((await post(`/projets-actes/${ID}/decision`, 'SECRETARIAT_CENTRAL', corps)).status).toBe(403);
    const res = await post(`/projets-actes/${ID}/decision`, 'DIRECTEUR_GENERAL', corps);
    expect(res.status).toBe(200);
    expect(projets.decider).toHaveBeenCalledWith(ID, corps, expect.objectContaining({ id: 'u-1' }));
  });

  it('lecture pour la rédaction et la signature, pas pour les autres', async () => {
    expect((await appel('/projets-actes?statut=SOUMIS', 'DIRECTEUR_GENERAL')).status).toBe(200);
    expect((await appel(`/projets-actes/${ID}`, 'SECRETARIAT_CENTRAL')).status).toBe(200);
    expect((await appel(`/projets-actes/${ID}/revisions/2`, 'DIRECTEUR_GENERAL')).status).toBe(200);
    expect(projets.revision).toHaveBeenCalledWith(ID, 2);
    expect((await appel('/modeles-actes?actif=true', 'DIRECTEUR_GENERAL')).status).toBe(200);
    expect(projets.listerModeles).toHaveBeenCalledWith(expect.objectContaining({ actif: true }));
    // « false » ne doit pas devenir vrai par la conversion implicite du ValidationPipe.
    expect((await appel('/modeles-actes?actif=false', 'DIRECTEUR_GENERAL')).status).toBe(200);
    expect(projets.listerModeles).toHaveBeenLastCalledWith(expect.objectContaining({ actif: false }));
    expect((await appel('/modeles-actes?actif=non', 'DIRECTEUR_GENERAL')).status).toBe(400);
    expect((await appel('/projets-actes', 'ENSEIGNANT')).status).toBe(403);
  });

  it.each([
    ['renvoi sans motif', { version: 1, decision: 'RENVOYER', revision: 1 }],
    ['décision inconnue', { version: 1, decision: 'VALIDER', revision: 1 }],
    ['révision absente', { version: 1, decision: 'SIGNER' }],
    ['champ en trop', { version: 1, decision: 'SIGNER', revision: 1, numero: 'ACT-1' }],
  ])('décision refusée (400) : %s', async (_cas, corps) => {
    expect((await post(`/projets-actes/${ID}/decision`, 'DIRECTEUR_GENERAL', corps)).status).toBe(400);
    expect(projets.decider).not.toHaveBeenCalled();
  });

  it.each([
    ['rubrique mal formée', '/projets-actes', { rubrique: 'note', objet: 'X', corps: 'Y' }],
    ['objet vide', '/projets-actes', { rubrique: 'NOTE_SERVICE', objet: ' ', corps: 'Y' }],
    ['modèle non UUID', '/projets-actes', { modeleId: 'abc', objet: 'X' }],
    ['abandon sans motif', `/projets-actes/${ID}/abandon`, { version: 1 }],
    ['soumission sans version', `/projets-actes/${ID}/soumission`, {}],
    [
      'code de modèle mal formé',
      '/modeles-actes',
      { code: 'a-b', rubrique: 'NOTE_SERVICE', libelle: 'L', corps: 'C' },
    ],
  ])('400 : %s', async (_cas, chemin, corps) => {
    expect((await post(chemin, 'SECRETARIAT_CENTRAL', corps)).status).toBe(400);
  });

  it('révision et modification de modèle par PATCH, identifiant contrôlé', async () => {
    const res = await appel(`/projets-actes/${ID}`, 'SECRETARIAT_CENTRAL', {
      method: 'PATCH',
      body: JSON.stringify({ version: 1, corps: 'Nouveau texte' }),
    });
    expect(res.status).toBe(200);
    expect(projets.reviser).toHaveBeenCalledWith(
      ID,
      { version: 1, corps: 'Nouveau texte' },
      expect.anything(),
    );
    const modele = await appel(`/modeles-actes/${ID}`, 'SECRETARIAT_CENTRAL', {
      method: 'PATCH',
      body: JSON.stringify({ version: 3, actif: false }),
    });
    expect(modele.status).toBe(200);
    expect((await appel('/projets-actes/pas-un-uuid', 'SECRETARIAT_CENTRAL')).status).toBe(400);
  });
});
