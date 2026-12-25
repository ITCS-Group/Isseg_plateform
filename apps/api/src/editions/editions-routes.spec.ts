import {
  CanActivate,
  ExecutionContext,
  Global,
  INestApplication,
  Module,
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
import { DocumentsModule } from '../documents/documents.module';
import { NumerotationService } from '../documents/numerotation.service';
import { StorageModule } from '../storage/storage.module';
import { StorageService } from '../storage/storage.service';
import { CONFIG_EDITIONS } from './editions.config';
import { EditionsModule } from './editions.module';
import { EditionsService } from './editions.service';

@Global()
@Module({
  providers: [
    { provide: StorageService, useValue: {} },
    { provide: NumerotationService, useValue: {} },
  ],
  exports: [StorageService, NumerotationService],
})
class DependancesSimulees {}

/**
 * Câblage réel de `EditionsModule` (E-01) : configuration injectée, gardes à
 * rôles configurables, ordre des routes (`catalogue` avant `:id`) et validation
 * des corps, à travers une vraie application HTTP. Service métier simulé.
 */
describe('Routes /publications (E-01)', () => {
  const ID = '550e8400-e29b-41d4-a716-446655440000';
  const GESTION = 'GESTION';
  const DECISION = 'DECISION';
  let app: INestApplication;
  let baseUrl: string;
  const editions = {
    rolesGestion: () => [GESTION],
    rolesDecision: () => [DECISION],
    rolesLecture: () => [GESTION, DECISION, 'LECTURE'],
    enregistrer: jest.fn(),
    modifier: jest.fn(),
    transmettre: jest.fn(),
    donnerAvis: jest.fn(),
    decider: jest.fn(),
    attribuerIsbn: jest.fn(),
    publier: jest.fn(),
    deposerBibliotheque: jest.fn(),
    retirer: jest.fn(),
    ajouterPiece: jest.fn(),
    lister: jest.fn(),
    catalogue: jest.fn(),
    detail: jest.fn(),
  };
  const mocks = Object.values(editions).filter((f): f is jest.Mock => jest.isMockFunction(f));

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
        DependancesSimulees,
        EditionsModule,
      ],
      providers: [
        { provide: APP_GUARD, useClass: AuthSimulee },
        { provide: APP_GUARD, useFactory: (r: Reflector) => new RolesGuard(r), inject: [Reflector] },
      ],
    })
      .overrideModule(StorageModule)
      .useModule(class StockageSimule {})
      .overrideModule(DocumentsModule)
      .useModule(class DocumentsSimule {})
      .overrideProvider(PrismaService)
      .useValue({})
      .overrideProvider(EditionsService)
      .useValue(editions)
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

  function appel(methode: string, chemin: string, roles: string, body?: unknown) {
    return fetch(`${baseUrl}/api/v1/publications${chemin}`, {
      method: methode,
      headers: { 'content-type': 'application/json', 'x-roles': roles },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  }

  const notice = { type: 'OUVRAGE', titre: 'Didactique', auteurs: ['A. Auteur'] };

  it('configuration injectée depuis configuration.ts', () => {
    expect(app.get(CONFIG_EDITIONS, { strict: false })).toMatchObject({ revues: ['Pesso', 'Faisceau'] });
  });

  it('GET /catalogue : tout compte connecté, sans être pris pour un identifiant', async () => {
    expect((await appel('GET', '/catalogue?q=dida', 'ETUDIANT')).status).toBe(200);
    expect(editions.catalogue).toHaveBeenCalledWith(expect.objectContaining({ q: 'dida', page: 1 }));
    expect(editions.detail).not.toHaveBeenCalled();
  });

  it.each([
    ['', 'lister'],
    [`/${ID}`, 'detail'],
  ] as const)('GET %s : lecteurs du module seulement', async (chemin, methode) => {
    expect((await appel('GET', chemin, 'LECTURE')).status).toBe(200);
    expect(editions[methode]).toHaveBeenCalledTimes(1);
    expect((await appel('GET', chemin, 'ADMIN')).status).toBe(403);
    expect(editions[methode]).toHaveBeenCalledTimes(1);
  });

  const FICHIER = '6ba7b810-9dad-41d1-80b4-00c04fd430c8';
  it.each([
    ['POST', '', 'enregistrer', notice, GESTION, 201],
    ['PUT', `/${ID}`, 'modifier', { ...notice, version: 1 }, GESTION, 200],
    ['POST', `/${ID}/pieces`, 'ajouterPiece', { fichierId: FICHIER, type: 'MANUSCRIT' }, GESTION, 200],
    ['POST', `/${ID}/transmission`, 'transmettre', { version: 1 }, GESTION, 200],
    ['POST', `/${ID}/avis`, 'donnerAvis', { lecteur: 'L. Lecteur', sens: 'FAVORABLE' }, GESTION, 200],
    [
      'POST',
      `/${ID}/decision`,
      'decider',
      { version: 1, decision: 'ACCEPTEE', dateDecision: '2026-12-20' },
      DECISION,
      200,
    ],
    ['POST', `/${ID}/isbn`, 'attribuerIsbn', { version: 1, isbn: '978-2-1234-5680-3' }, GESTION, 200],
    ['POST', `/${ID}/publication`, 'publier', { version: 1, datePublication: '2026-12-20' }, GESTION, 200],
    [
      'POST',
      `/${ID}/depot-bibliotheque`,
      'deposerBibliotheque',
      { version: 1, dateDepot: '2026-12-20', exemplaires: 2 },
      GESTION,
      200,
    ],
    ['POST', `/${ID}/retrait`, 'retirer', { version: 1, motif: 'Auteur désisté' }, GESTION, 200],
  ] as const)('%s %s → %s, réservé à son rôle', async (verbe, chemin, methode, corps, role, statut) => {
    for (const refuse of ['ADMIN', 'LECTURE', role === GESTION ? DECISION : GESTION]) {
      expect((await appel(verbe, chemin, refuse, corps)).status).toBe(403);
    }
    expect(editions[methode]).not.toHaveBeenCalled();
    expect((await appel(verbe, chemin, role, corps)).status).toBe(statut);
    expect(editions[methode]).toHaveBeenCalledWith(
      ...(methode === 'enregistrer' ? [corps, 'u-1'] : [ID, corps, 'u-1']),
    );
  });

  it.each([
    ['sans auteur', 'POST', '', { ...notice, auteurs: [] }, GESTION],
    ['auteur vide', 'POST', '', { ...notice, auteurs: ['  '] }, GESTION],
    ['champ inconnu', 'POST', '', { ...notice, statut: 'PUBLIEE' }, GESTION],
    ['version absente', 'PUT', `/${ID}`, notice, GESTION],
    [
      'rejet sans motif',
      'POST',
      `/${ID}/decision`,
      { version: 1, decision: 'REJETEE', dateDecision: '2026-12-20' },
      DECISION,
    ],
    [
      'révision avec un motif vide',
      'POST',
      `/${ID}/decision`,
      { version: 1, decision: 'A_REVISER', dateDecision: '2026-12-20', motif: '  ' },
      DECISION,
    ],
    [
      'décision hors liste',
      'POST',
      `/${ID}/decision`,
      { version: 1, decision: 'PUBLIEE', dateDecision: '2026-12-20', motif: 'x' },
      DECISION,
    ],
    ['date inexistante', 'POST', `/${ID}/publication`, { version: 1, datePublication: '2026-02-30' }, GESTION],
    ['retrait sans motif', 'POST', `/${ID}/retrait`, { version: 1, motif: ' ' }, GESTION],
    ['identifiant invalide', 'POST', '/abc/transmission', { version: 1 }, GESTION],
  ])('400 : %s', async (_cas, verbe, chemin, corps, role) => {
    expect((await appel(verbe, chemin, role, corps)).status).toBe(400);
  });
});
