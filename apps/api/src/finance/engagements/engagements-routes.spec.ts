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
import { NotificationsModule } from '../../notifications/notifications.module';
import { StorageModule } from '../../storage/storage.module';
import { TypesDepenseService } from '../types-depense/types-depense.service';
import { EngagementsModule } from './engagements.module';
import { EngagementsService } from './engagements.service';

/**
 * Câblage réel de `EngagementsModule` (F-02, F-03) : configuration injectée depuis
 * `configuration.ts`, gardes à rôles configurables et validation des corps, à
 * travers une vraie application HTTP. Service métier simulé.
 */
describe('Routes /engagements-depense et /types-depense (F-02, F-03)', () => {
  const ID = '550e8400-e29b-41d4-a716-446655440000';
  let app: INestApplication;
  let baseUrl: string;
  const engagements = {
    rolesConstitution: () => ['DAF'],
    rolesDecision: () => ['CONTROLEUR_FINANCIER', 'DIRECTEUR_GENERAL', 'AGENT_COMPTABLE'],
    rolesLecture: () => ['DAF', 'CONTROLEUR_FINANCIER', 'DIRECTEUR_GENERAL', 'AGENT_COMPTABLE'],
    creer: jest.fn(),
    lister: jest.fn(),
    detail: jest.fn(),
    modifier: jest.fn(),
    ajouterPiece: jest.fn(),
    rattacherPiece: jest.fn(),
    transmettre: jest.fn(),
    decider: jest.fn(),
    annuler: jest.fn(),
  };
  const types = {
    rolesGestion: () => ['DAF', 'CONTROLEUR_FINANCIER'],
    rolesLecture: () => ['DAF', 'CONTROLEUR_FINANCIER', 'DIRECTEUR_GENERAL', 'AGENT_COMPTABLE'],
    lister: jest.fn(),
    detail: jest.fn(),
    creer: jest.fn(),
    modifier: jest.fn(),
    ajouterPiece: jest.fn(),
    modifierPiece: jest.fn(),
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
        EngagementsModule,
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
      .overrideModule(NotificationsModule)
      .useModule(class NotificationsSimule {})
      .overrideProvider(PrismaService)
      .useValue({ auditLog: { create: jest.fn() } })
      .overrideProvider(EngagementsService)
      .useValue(engagements)
      .overrideProvider(TypesDepenseService)
      .useValue(types)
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
    for (const fn of [...Object.values(engagements), ...Object.values(types)]) {
      if (jest.isMockFunction(fn)) fn.mockResolvedValue({ id: ID });
    }
  });

  function appel(chemin: string, roles: string, init: RequestInit = {}) {
    return fetch(`${baseUrl}/api/v1/engagements-depense${chemin}`, {
      ...init,
      headers: { 'content-type': 'application/json', 'x-roles': roles, ...(init.headers ?? {}) },
    });
  }

  const dossier = { objet: 'Fournitures', beneficiaire: 'Papeterie de Conakry', montant: '1500000' };

  it('POST / : 201 pour la DAF, délégation ; 403 pour les autres acteurs de la chaîne', async () => {
    const res = await appel('', 'DAF', { method: 'POST', body: JSON.stringify(dossier) });
    expect(res.status).toBe(201);
    expect(engagements.creer).toHaveBeenCalledWith(dossier, expect.objectContaining({ roles: ['DAF'] }));
    for (const roles of ['CONTROLEUR_FINANCIER', 'DIRECTEUR_GENERAL', 'ADMIN']) {
      expect((await appel('', roles, { method: 'POST', body: JSON.stringify(dossier) })).status).toBe(403);
    }
  });

  it.each([
    ['montant flottant JSON', { ...dossier, montant: 1500000 }],
    ['montant à trois décimales', { ...dossier, montant: '10.123' }],
    ['montant négatif', { ...dossier, montant: '-5' }],
    ['objet vide', { ...dossier, objet: ' ' }],
    ['statut imposé', { ...dossier, statut: 'VISE' }],
    ['clé non UUID', { ...dossier, cleIdempotence: 'abc' }],
  ])('POST / : 400 (%s)', async (_cas, body) => {
    expect((await appel('', 'DAF', { method: 'POST', body: JSON.stringify(body) })).status).toBe(400);
    expect(engagements.creer).not.toHaveBeenCalled();
  });

  it('lecture ouverte à la chaîne, filtres transmis ; ADMIN refusé', async () => {
    expect(
      (await appel('?aTraiter=true&statut=SOUMIS_CONTROLE&page=1&limit=5', 'CONTROLEUR_FINANCIER')).status,
    ).toBe(200);
    expect(engagements.lister).toHaveBeenCalledWith(
      { aTraiter: true, statut: 'SOUMIS_CONTROLE', page: 1, limit: 5 },
      expect.anything(),
    );
    expect((await appel(`/${ID}`, 'AGENT_COMPTABLE')).status).toBe(200);
    expect((await appel('', 'ADMIN')).status).toBe(403);
    expect((await appel('/pas-un-uuid', 'DAF')).status).toBe(400);
  });

  it('décision : rôles de décision admis, DAF refusée, motif exigé pour un rejet', async () => {
    const decision = (roles: string, body: unknown) =>
      appel(`/${ID}/decision`, roles, { method: 'POST', body: JSON.stringify(body) });
    expect((await decision('DIRECTEUR_GENERAL', { version: 2, decision: 'APPROUVE' })).status).toBe(200);
    expect(engagements.decider).toHaveBeenCalledWith(
      ID,
      { version: 2, decision: 'APPROUVE' },
      expect.anything(),
    );
    expect((await decision('DAF', { version: 2, decision: 'APPROUVE' })).status).toBe(403);
    expect((await decision('CONTROLEUR_FINANCIER', { version: 2, decision: 'REJETE' })).status).toBe(400);
    expect(
      (await decision('CONTROLEUR_FINANCIER', { version: 2, decision: 'ANNULE', motif: 'x' })).status,
    ).toBe(400);
    expect((await decision('CONTROLEUR_FINANCIER', { decision: 'APPROUVE' })).status).toBe(400);
  });

  it('transmission, annulation, modification et pièces : DAF seulement', async () => {
    const post = (chemin: string, roles: string, body: unknown) =>
      appel(chemin, roles, { method: 'POST', body: JSON.stringify(body) });
    expect((await post(`/${ID}/transmission`, 'DAF', { version: 1 })).status).toBe(200);
    expect((await post(`/${ID}/annulation`, 'DAF', { version: 1, motif: 'Doublon' })).status).toBe(200);
    expect((await post(`/${ID}/annulation`, 'DAF', { version: 1 })).status).toBe(400);
    expect((await post(`/${ID}/pieces`, 'DAF', { fichierId: ID })).status).toBe(201);
    expect(
      (
        await appel(`/${ID}`, 'DAF', {
          method: 'PATCH',
          body: JSON.stringify({ version: 1, montant: '2000000' }),
        })
      ).status,
    ).toBe(200);
    expect(
      (await appel(`/${ID}`, 'DAF', { method: 'PATCH', body: JSON.stringify({ version: 1, objet: null }) }))
        .status,
    ).toBe(400);
    expect((await post(`/${ID}/transmission`, 'CONTROLEUR_FINANCIER', { version: 1 })).status).toBe(403);
  });

  it('rattachement d’une pièce à une pièce exigée (F-03) : DAF seulement, null admis, version exigée', async () => {
    const patch = (roles: string, body: unknown) =>
      appel(`/${ID}/pieces/${ID}`, roles, { method: 'PATCH', body: JSON.stringify(body) });
    expect((await patch('DAF', { version: 1, pieceExigeeId: ID })).status).toBe(200);
    expect(engagements.rattacherPiece).toHaveBeenCalledWith(
      ID,
      ID,
      { version: 1, pieceExigeeId: ID },
      expect.anything(),
    );
    expect((await patch('DAF', { version: 1, pieceExigeeId: null })).status).toBe(200);
    expect((await patch('DAF', { version: 1 })).status).toBe(400);
    expect((await patch('DAF', { pieceExigeeId: ID })).status).toBe(400);
    expect((await patch('CONTROLEUR_FINANCIER', { version: 1, pieceExigeeId: ID })).status).toBe(403);
  });

  it('pièce jointe et type de dépense : identifiants UUID exigés (F-03)', async () => {
    const post = (chemin: string, body: unknown) =>
      appel(chemin, 'DAF', { method: 'POST', body: JSON.stringify(body) });
    expect((await post(`/${ID}/pieces`, { fichierId: ID, pieceExigeeId: ID })).status).toBe(201);
    expect((await post(`/${ID}/pieces`, { fichierId: ID, pieceExigeeId: 'x' })).status).toBe(400);
    expect((await post('', { ...dossier, typeDepenseId: 'x' })).status).toBe(400);
    expect((await post('', { ...dossier, typeDepenseId: ID })).status).toBe(201);
  });

  describe('/types-depense', () => {
    function types_(chemin: string, roles: string, init: RequestInit = {}) {
      return fetch(`${baseUrl}/api/v1/types-depense${chemin}`, {
        ...init,
        headers: { 'content-type': 'application/json', 'x-roles': roles },
      });
    }

    it('lecture par la chaîne de dépense, filtres transmis ; autres rôles refusés', async () => {
      expect((await types_('?actif=true&q=fourn', 'DIRECTEUR_GENERAL')).status).toBe(200);
      expect(types.lister).toHaveBeenCalledWith({ actif: true, q: 'fourn', page: 1, limit: 20 });
      expect((await types_(`/${ID}`, 'AGENT_COMPTABLE')).status).toBe(200);
      expect((await types_('', 'ENSEIGNANT')).status).toBe(403);
      expect((await types_('', 'ADMIN')).status).toBe(403);
    });

    it('gestion : DAF et contrôle financier ; code normalisé, immuable', async () => {
      const corps = { code: ' fournitures ', libelle: 'Achat de fournitures' };
      const post = (roles: string, body: unknown) =>
        types_('', roles, { method: 'POST', body: JSON.stringify(body) });
      expect((await post('CONTROLEUR_FINANCIER', corps)).status).toBe(201);
      expect(types.creer).toHaveBeenCalledWith(
        { code: 'FOURNITURES', libelle: 'Achat de fournitures' },
        'u-1',
      );
      expect((await post('DIRECTEUR_GENERAL', corps)).status).toBe(403);
      expect((await post('DAF', { ...corps, code: '1-mauvais' })).status).toBe(400);
      expect((await post('DAF', { code: 'X' })).status).toBe(400);
      const patch = (chemin: string, body: unknown) =>
        types_(chemin, 'DAF', { method: 'PATCH', body: JSON.stringify(body) });
      expect((await patch(`/${ID}`, { actif: false })).status).toBe(200);
      expect((await patch(`/${ID}`, { code: 'AUTRE' })).status).toBe(400);
      expect((await patch(`/${ID}`, { libelle: null })).status).toBe(400);
    });

    it('pièces exigées : ajout et désactivation par les gestionnaires', async () => {
      const ajout = await types_(`/${ID}/pieces`, 'DAF', {
        method: 'POST',
        body: JSON.stringify({ code: 'FACTURE_PROFORMA', libelle: 'Facture proforma', obligatoire: true }),
      });
      expect(ajout.status).toBe(201);
      const desactivation = await types_(`/${ID}/pieces/${ID}`, 'CONTROLEUR_FINANCIER', {
        method: 'PATCH',
        body: JSON.stringify({ actif: false }),
      });
      expect(desactivation.status).toBe(200);
      expect(types.modifierPiece).toHaveBeenCalledWith(ID, ID, { actif: false }, 'u-1');
      expect(
        (
          await types_(`/${ID}/pieces`, 'AGENT_COMPTABLE', {
            method: 'POST',
            body: JSON.stringify({ code: 'A', libelle: 'B' }),
          })
        ).status,
      ).toBe(403);
    });
  });
});
