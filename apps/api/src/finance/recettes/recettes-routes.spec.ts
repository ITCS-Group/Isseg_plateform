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
import { OrdresRecettesService } from './ordres-recettes.service';
import { RecettesModule } from './recettes.module';
import { SubventionsService } from './subventions.service';

/**
 * Câblage réel de `RecettesModule` (F-05) : configuration injectée depuis
 * `configuration.ts` (valeurs par défaut), gardes à rôles configurables et
 * validation des corps, à travers une vraie application HTTP. Services simulés.
 */
describe('Routes /ordres-recettes et /subventions-trimestrielles (F-05)', () => {
  const ID = '550e8400-e29b-41d4-a716-446655440000';
  let app: INestApplication;
  let baseUrl: string;
  const lecture = ['DAF', 'CONTROLEUR_FINANCIER', 'AGENT_COMPTABLE', 'DIRECTEUR_GENERAL', 'ADMIN'];
  const ordres = {
    rolesSaisie: () => ['DAF'],
    rolesRecouvrement: () => ['AGENT_COMPTABLE'],
    rolesPieces: () => ['DAF', 'AGENT_COMPTABLE'],
    rolesLecture: () => lecture,
    creer: jest.fn(),
    lister: jest.fn(),
    detail: jest.fn(),
    modifier: jest.fn(),
    ajouterPiece: jest.fn(),
    emettre: jest.fn(),
    recouvrer: jest.fn(),
    annuler: jest.fn(),
  };
  const subventions = {
    rolesGestion: () => ['DAF', 'AGENT_COMPTABLE'],
    creer: jest.fn(),
    lister: jest.fn(),
    suivi: jest.fn(),
    retards: jest.fn(),
    alerter: jest.fn(),
    detail: jest.fn(),
    modifier: jest.fn(),
    ajouterReception: jest.fn(),
    annulerReception: jest.fn(),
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
        RecettesModule,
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
      .overrideProvider(OrdresRecettesService)
      .useValue(ordres)
      .overrideProvider(SubventionsService)
      .useValue(subventions)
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
    for (const fn of [...Object.values(ordres), ...Object.values(subventions)]) {
      if (jest.isMockFunction(fn)) fn.mockResolvedValue({ id: ID });
    }
  });

  function appel(racine: string, chemin: string, roles: string, init: RequestInit = {}) {
    return fetch(`${baseUrl}/api/v1/${racine}${chemin}`, {
      ...init,
      headers: { 'content-type': 'application/json', 'x-roles': roles, ...(init.headers ?? {}) },
    });
  }
  const ordre = (chemin: string, roles: string, init?: RequestInit) =>
    appel('ordres-recettes', chemin, roles, init);
  const subv = (chemin: string, roles: string, init?: RequestInit) =>
    appel('subventions-trimestrielles', chemin, roles, init);
  const post = (body: unknown): RequestInit => ({ method: 'POST', body: JSON.stringify(body) });

  const saisie = { objet: 'Subvention T1', origine: 'SUBVENTION_ETAT', montant: '250000000', exercice: 2027 };

  describe('/ordres-recettes', () => {
    it('POST / : 201 pour la DAF ; 403 pour les autres rôles, ADMIN compris', async () => {
      expect((await ordre('', 'DAF', post(saisie))).status).toBe(201);
      expect(ordres.creer).toHaveBeenCalledWith(saisie, expect.objectContaining({ roles: ['DAF'] }));
      for (const roles of ['AGENT_COMPTABLE', 'DIRECTEUR_GENERAL', 'ADMIN', 'COMPTABLE']) {
        expect((await ordre('', roles, post(saisie))).status).toBe(403);
      }
    });

    it.each([
      ['montant flottant JSON', { ...saisie, montant: 250000000 }],
      ['montant négatif', { ...saisie, montant: '-5' }],
      ['origine inconnue (frais d’inscription)', { ...saisie, origine: 'FRAIS_INSCRIPTION' }],
      ['exercice hors bornes', { ...saisie, exercice: 1999 }],
      ['exercice absent', { objet: 'x', origine: 'AUTRE', montant: '1' }],
      ['statut imposé', { ...saisie, statut: 'RECOUVRE' }],
      ['numéro imposé', { ...saisie, numero: 'OR-1' }],
    ])('POST / : 400 (%s)', async (_cas, body) => {
      expect((await ordre('', 'DAF', post(body))).status).toBe(400);
      expect(ordres.creer).not.toHaveBeenCalled();
    });

    it('lecture : DAF, contrôle financier, agence comptable, DG, ADMIN ; filtres transmis', async () => {
      for (const roles of lecture) {
        expect((await ordre('?statut=EMIS&origine=SUBVENTION_ETAT&exercice=2027', roles)).status).toBe(200);
      }
      expect(ordres.lister).toHaveBeenCalledWith({
        statut: 'EMIS',
        origine: 'SUBVENTION_ETAT',
        exercice: 2027,
        page: 1,
        limit: 20,
      });
      expect((await ordre(`/${ID}`, 'ADMIN')).status).toBe(200);
      expect((await ordre('', 'ENSEIGNANT')).status).toBe(403);
      expect((await ordre('/pas-un-uuid', 'DAF')).status).toBe(400);
      expect((await ordre('?limit=500', 'DAF')).status).toBe(400);
    });

    it('émission, annulation et modification : DAF seulement', async () => {
      expect((await ordre(`/${ID}/emission`, 'DAF', post({ version: 1 }))).status).toBe(200);
      expect((await ordre(`/${ID}/emission`, 'AGENT_COMPTABLE', post({ version: 1 }))).status).toBe(403);
      expect((await ordre(`/${ID}/emission`, 'DAF', post({}))).status).toBe(400);
      expect((await ordre(`/${ID}/annulation`, 'DAF', post({ version: 2, motif: 'Doublon' }))).status).toBe(
        200,
      );
      expect((await ordre(`/${ID}/annulation`, 'DAF', post({ version: 2 }))).status).toBe(400);
      const patch = (body: unknown) =>
        ordre(`/${ID}`, 'DAF', { method: 'PATCH', body: JSON.stringify(body) });
      expect((await patch({ version: 1, montant: '1000' })).status).toBe(200);
      expect((await patch({ version: 1, debiteur: null })).status).toBe(200);
      expect((await patch({ version: 1, objet: null })).status).toBe(400);
    });

    it('recouvrement : agence comptable seulement, date AAAA-MM-JJ exigée', async () => {
      const corps = { version: 2, dateRecouvrement: '2027-02-10', reference: 'AVIS-12' };
      expect((await ordre(`/${ID}/recouvrement`, 'AGENT_COMPTABLE', post(corps))).status).toBe(200);
      expect(ordres.recouvrer).toHaveBeenCalledWith(ID, corps, expect.anything());
      expect((await ordre(`/${ID}/recouvrement`, 'DAF', post(corps))).status).toBe(403);
      expect(
        (
          await ordre(
            `/${ID}/recouvrement`,
            'AGENT_COMPTABLE',
            post({ ...corps, dateRecouvrement: '10/02/2027' }),
          )
        ).status,
      ).toBe(400);
    });

    it('pièces : DAF et agence comptable', async () => {
      expect((await ordre(`/${ID}/pieces`, 'DAF', post({ fichierId: ID }))).status).toBe(201);
      expect((await ordre(`/${ID}/pieces`, 'AGENT_COMPTABLE', post({ fichierId: ID }))).status).toBe(201);
      expect((await ordre(`/${ID}/pieces`, 'DIRECTEUR_GENERAL', post({ fichierId: ID }))).status).toBe(403);
      expect((await ordre(`/${ID}/pieces`, 'DAF', post({ fichierId: 'x' }))).status).toBe(400);
    });
  });

  describe('/subventions-trimestrielles', () => {
    const attendu = { exercice: 2027, trimestre: 1, montantAttendu: '250000000' };

    it('échéancier : DAF et agence comptable ; trimestre 1 à 4', async () => {
      expect((await subv('', 'DAF', post(attendu))).status).toBe(201);
      expect(
        (await subv('', 'AGENT_COMPTABLE', post({ ...attendu, dateEcheance: '2027-04-15' }))).status,
      ).toBe(201);
      expect((await subv('', 'DIRECTEUR_GENERAL', post(attendu))).status).toBe(403);
      expect((await subv('', 'DAF', post({ ...attendu, trimestre: 5 }))).status).toBe(400);
      expect((await subv('', 'DAF', post({ ...attendu, montantAttendu: 1 }))).status).toBe(400);
      expect((await subv('', 'DAF', post({ ...attendu, dateEcheance: '2027-02-30' }))).status).toBe(400);
    });

    it('lecture : liste, suivi (exercice exigé), retards ; routes fixes avant /:id', async () => {
      expect((await subv('?exercice=2027', 'CONTROLEUR_FINANCIER')).status).toBe(200);
      expect(subventions.lister).toHaveBeenCalledWith({ exercice: 2027, page: 1, limit: 20 });
      expect((await subv('/suivi?exercice=2027', 'ADMIN')).status).toBe(200);
      expect(subventions.suivi).toHaveBeenCalledWith(2027);
      expect((await subv('/suivi', 'DAF')).status).toBe(400);
      expect((await subv('/retards?aAlerter=true', 'DIRECTEUR_GENERAL')).status).toBe(200);
      expect(subventions.retards).toHaveBeenCalledWith({ aAlerter: true, page: 1, limit: 20 });
      expect(subventions.detail).not.toHaveBeenCalled();
      expect((await subv(`/${ID}`, 'AGENT_COMPTABLE')).status).toBe(200);
      expect((await subv('', 'ENSEIGNANT')).status).toBe(403);
    });

    it('réceptions et annulation : gestionnaires, version et motif exigés', async () => {
      const reception = {
        version: 1,
        dateReception: '2027-04-12',
        montant: '120000000',
        ordreRecettesId: ID,
      };
      expect((await subv(`/${ID}/receptions`, 'AGENT_COMPTABLE', post(reception))).status).toBe(201);
      expect(subventions.ajouterReception).toHaveBeenCalledWith(ID, reception, expect.anything());
      expect((await subv(`/${ID}/receptions`, 'DIRECTEUR_GENERAL', post(reception))).status).toBe(403);
      expect(
        (await subv(`/${ID}/receptions`, 'DAF', post({ ...reception, version: undefined }))).status,
      ).toBe(400);
      const annulation = `/${ID}/receptions/${ID}/annulation`;
      expect((await subv(annulation, 'DAF', post({ version: 2, motif: 'Saisie en double' }))).status).toBe(
        200,
      );
      expect((await subv(annulation, 'DAF', post({ version: 2 }))).status).toBe(400);
    });

    it('alertes : gestionnaires seulement', async () => {
      expect((await subv('/alertes', 'DAF', { method: 'POST' })).status).toBe(200);
      expect(subventions.alerter).toHaveBeenCalledWith('u-1');
      expect((await subv('/alertes', 'ADMIN', { method: 'POST' })).status).toBe(403);
    });

    it('modification : gestionnaires, null refusé pour le montant', async () => {
      const patch = (body: unknown) => subv(`/${ID}`, 'DAF', { method: 'PATCH', body: JSON.stringify(body) });
      expect((await patch({ version: 1, montantAttendu: '300000000' })).status).toBe(200);
      expect((await patch({ version: 1, montantAttendu: null })).status).toBe(400);
      expect((await patch({ version: 1, observations: null })).status).toBe(200);
    });
  });
});
