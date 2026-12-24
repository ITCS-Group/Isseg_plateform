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
import { AuditModule } from '../../common/audit/audit.module';
import { PrismaModule } from '../../database/prisma/prisma.module';
import { PrismaService } from '../../database/prisma/prisma.service';
import { StorageModule } from '../../storage/storage.module';
import { PiecesDossierService } from './pieces-dossier.service';
import { PiecesRequisesModule } from './pieces-requises.module';
import { PiecesRequisesService } from './pieces-requises.service';

/**
 * Câblage réel de `PiecesRequisesModule` (S-03) : rôles, validation des
 * corps et des paramètres à travers une vraie application HTTP. Services
 * métier simulés.
 */
describe('Routes pièces requises (S-03)', () => {
  const ID = '550e8400-e29b-41d4-a716-446655440000';
  const ID2 = '650e8400-e29b-41d4-a716-446655440000';
  let app: INestApplication;
  let baseUrl: string;
  const referentiel = { lister: jest.fn(), creer: jest.fn(), modifier: jest.fn() };
  const dossier = { lister: jest.fn(), constater: jest.fn(), retirer: jest.fn() };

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
      imports: [PrismaModule, AuditModule, PiecesRequisesModule],
      providers: [
        { provide: APP_GUARD, useClass: AuthSimulee },
        { provide: APP_GUARD, useFactory: (r: Reflector) => new RolesGuard(r), inject: [Reflector] },
      ],
    })
      .overrideModule(StorageModule)
      .useModule(class StockageSimule {})
      .overrideProvider(PrismaService)
      .useValue({})
      .overrideProvider(PiecesRequisesService)
      .useValue(referentiel)
      .overrideProvider(PiecesDossierService)
      .useValue(dossier)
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
    for (const fn of [...Object.values(referentiel), ...Object.values(dossier)]) {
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
  const patch = (chemin: string, roles: string, corps: unknown) =>
    appel(chemin, roles, { method: 'PATCH', body: JSON.stringify(corps) });

  const piece = { typeDossier: 'INSCRIPTION', code: 'EXTRAIT_NAISSANCE', libelle: 'Extrait de naissance' };

  describe('RBAC', () => {
    it.each([
      ['GET', '/pieces-requises'],
      ['GET', `/dossiers-inscription/${ID}/pieces`],
    ])('%s %s : SCOLARITE et ADMIN seulement', async (_m, chemin) => {
      expect((await appel(chemin, 'SCOLARITE')).status).toBe(200);
      expect((await appel(chemin, 'ADMIN')).status).toBe(200);
      expect((await appel(chemin, 'ETUDIANT')).status).toBe(403);
      expect((await appel(chemin, 'BIBLIOTHECAIRE')).status).toBe(403);
    });

    it('écritures refusées hors Scolarité (403), sans appel au service', async () => {
      expect((await post('/pieces-requises', 'ENSEIGNANT', piece)).status).toBe(403);
      expect((await patch(`/pieces-requises/${ID}`, 'ETUDIANT', { actif: false })).status).toBe(403);
      expect(
        (await post(`/dossiers-inscription/${ID}/pieces`, 'ETUDIANT', { pieceRequiseId: ID2 })).status,
      ).toBe(403);
      expect(
        (await post(`/dossiers-inscription/${ID}/pieces/${ID2}/retrait`, 'ETUDIANT', { motif: 'x' })).status,
      ).toBe(403);
      for (const fn of [...Object.values(referentiel), ...Object.values(dossier)]) {
        expect(fn).not.toHaveBeenCalled();
      }
    });
  });

  describe('référentiel', () => {
    it('POST : corps transmis, 201', async () => {
      const res = await post('/pieces-requises', 'SCOLARITE', {
        ...piece,
        fichierExige: true,
        nombreExemplaires: 2,
      });
      expect(res.status).toBe(201);
      expect(referentiel.creer).toHaveBeenCalledWith(
        expect.objectContaining({ ...piece, fichierExige: true, nombreExemplaires: 2 }),
        'u-1',
      );
    });

    it.each([
      ['type inconnu', { ...piece, typeDossier: 'MASTER' }],
      ['code en minuscules', { ...piece, code: 'extrait' }],
      ['libellé vide', { ...piece, libelle: '   ' }],
      ['booléen en texte', { ...piece, fichierExige: 'oui' }],
      ['booléen « true » en texte', { ...piece, obligatoire: 'true' }],
      ['zéro exemplaire', { ...piece, nombreExemplaires: 0 }],
      ['filière non UUID', { ...piece, filiereId: 'SEDU' }],
      ['champ inconnu', { ...piece, actif: false }],
    ])('POST refusé (400) : %s', async (_cas, corps) => {
      expect((await post('/pieces-requises', 'SCOLARITE', corps)).status).toBe(400);
      expect(referentiel.creer).not.toHaveBeenCalled();
    });

    it('PATCH : désactivation acceptée ; type, code et null sur un champ requis refusés', async () => {
      expect((await patch(`/pieces-requises/${ID}`, 'ADMIN', { actif: false })).status).toBe(200);
      expect(referentiel.modifier).toHaveBeenCalledWith(ID, { actif: false }, 'u-1');
      expect((await patch(`/pieces-requises/${ID}`, 'ADMIN', { description: null })).status).toBe(200);

      for (const corps of [
        { code: 'AUTRE' },
        { typeDossier: 'REINSCRIPTION' },
        { libelle: null },
        { actif: 'non' },
      ]) {
        expect((await patch(`/pieces-requises/${ID}`, 'ADMIN', corps)).status).toBe(400);
      }
      expect((await patch('/pieces-requises/abc', 'ADMIN', { actif: false })).status).toBe(400);
    });

    it('GET : filtres convertis (actif=false reste false)', async () => {
      expect(
        (await appel('/pieces-requises?typeDossier=REINSCRIPTION&actif=false', 'SCOLARITE')).status,
      ).toBe(200);
      expect(referentiel.lister).toHaveBeenCalledWith(
        expect.objectContaining({ typeDossier: 'REINSCRIPTION', actif: false }),
      );
      expect((await appel('/pieces-requises?typeDossier=X', 'SCOLARITE')).status).toBe(400);
    });
  });

  describe('pièces du dossier', () => {
    it('constat : 201, utilisateur transmis ; corps invalides refusés', async () => {
      const res = await post(`/dossiers-inscription/${ID}/pieces`, 'SCOLARITE', {
        pieceRequiseId: ID2,
        observation: 'Original présenté',
      });
      expect(res.status).toBe(201);
      expect(dossier.constater).toHaveBeenCalledWith(
        ID,
        { pieceRequiseId: ID2, observation: 'Original présenté' },
        expect.objectContaining({ id: 'u-1' }),
      );

      for (const corps of [{}, { pieceRequiseId: 'x' }, { pieceRequiseId: ID2, fichierId: 'x' }]) {
        expect((await post(`/dossiers-inscription/${ID}/pieces`, 'SCOLARITE', corps)).status).toBe(400);
      }
      expect(
        (await post('/dossiers-inscription/abc/pieces', 'SCOLARITE', { pieceRequiseId: ID2 })).status,
      ).toBe(400);
    });

    it('retrait : 200, motif obligatoire', async () => {
      const chemin = `/dossiers-inscription/${ID}/pieces/${ID2}/retrait`;
      expect((await post(chemin, 'SCOLARITE', { motif: 'Copie non légalisée' })).status).toBe(200);
      expect(dossier.retirer).toHaveBeenCalledWith(
        ID,
        ID2,
        { motif: 'Copie non légalisée' },
        expect.objectContaining({ id: 'u-1' }),
      );
      expect((await post(chemin, 'SCOLARITE', {})).status).toBe(400);
      expect((await post(chemin, 'SCOLARITE', { motif: '  ' })).status).toBe(400);
    });
  });
});
