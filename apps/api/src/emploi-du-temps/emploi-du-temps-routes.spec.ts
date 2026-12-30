import {
  CanActivate,
  ExecutionContext,
  INestApplication,
  Module,
  ValidationPipe,
  VersioningType,
} from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { AuditModule } from '../common/audit/audit.module';
import configuration from '../config/configuration';
import { PrismaModule } from '../database/prisma/prisma.module';
import { PrismaService } from '../database/prisma/prisma.service';
import { NotificationsModule } from '../notifications/notifications.module';
import { CreneauxService } from './creneaux.service';
import { EmploiDuTempsModule } from './emploi-du-temps.module';
import { SeancesService } from './seances.service';
import { SemestresService } from './semestres.service';

@Module({})
class ModuleSimule {}

/** Câblage réel du module : gardes configurables et validation, services simulés. */
describe('Routes /emplois-du-temps', () => {
  const ID = '550e8400-e29b-41d4-a716-446655440000';
  let app: INestApplication;
  let baseUrl: string;
  const semestres = { lister: jest.fn(), creer: jest.fn(), modifier: jest.fn() };
  const creneaux = {
    creer: jest.fn(),
    modifier: jest.fn(),
    supprimer: jest.fn(),
    annuler: jest.fn(),
    deplacer: jest.fn(),
    retablir: jest.fn(),
  };
  const seances = {
    classes: jest.fn(),
    creneaux: jest.fn(),
    coursDeClasse: jest.fn(),
    seances: jest.fn(),
    mesSeances: jest.fn(),
  };
  const mocks = [semestres, creneaux, seances].flatMap((s) => Object.values(s));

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
        EmploiDuTempsModule,
      ],
      providers: [{ provide: APP_GUARD, useClass: AuthSimulee }],
    })
      .overrideModule(NotificationsModule)
      .useModule(ModuleSimule)
      .overrideProvider(PrismaService)
      .useValue({})
      .overrideProvider(SemestresService)
      .useValue(semestres)
      .overrideProvider(CreneauxService)
      .useValue(creneaux)
      .overrideProvider(SeancesService)
      .useValue(seances)
      .compile();
    app = moduleRef.createNestApplication({ logger: false });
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

  afterAll(() => app.close());
  beforeEach(() => mocks.forEach((fn) => fn.mockReset().mockResolvedValue({ id: ID })));

  const appel = async (roles: string, methode: string, chemin: string, corps?: unknown) =>
    (
      await fetch(`${baseUrl}/v1/emplois-du-temps${chemin}`, {
        method: methode,
        headers: { 'content-type': 'application/json', 'x-roles': roles },
        body: corps === undefined ? undefined : JSON.stringify(corps),
      })
    ).status;

  const place = { jour: 1, heureDebut: '08:00', heureFin: '10:00', localId: null };
  const annulation = { date: '2026-11-02', motif: 'Mission' };
  const ecritures = [
    ['POST', '/semestres', { anneeId: ID, numero: 1, dateDebut: '2026-10-05', dateFin: '2027-02-13' }, 201],
    ['PUT', `/semestres/${ID}`, { dateDebut: '2026-10-05', dateFin: '2027-02-13' }, 200],
    ['POST', '/creneaux', { ...place, semestreId: ID, coursClasseId: ID }, 201],
    ['PUT', `/creneaux/${ID}`, { ...place, version: 1 }, 200],
    ['DELETE', `/creneaux/${ID}`, undefined, 204],
    ['POST', `/creneaux/${ID}/annulations`, annulation, 204],
    [
      'POST',
      `/creneaux/${ID}/deplacements`,
      { ...annulation, nouvelleDate: '2026-11-04', heureDebut: '14:00', heureFin: '16:00' },
      204,
    ],
    ['DELETE', `/creneaux/${ID}/exceptions/2026-11-02`, undefined, 204],
  ] as const;

  it.each(ecritures)('%s %s : Scolarité seulement', async (methode, chemin, corps, statut) => {
    expect(await appel('SCOLARITE', methode, chemin, corps)).toBe(statut);
    for (const role of ['ADMIN', 'DGA_ETUDES', 'CHEF_DEPARTEMENT', 'ENSEIGNANT', 'ETUDIANT']) {
      expect(await appel(role, methode, chemin, corps)).toBe(403);
    }
  });

  it.each([
    `/creneaux?semestreId=${ID}`,
    `/cours?classeId=${ID}`,
    '/classes?q=L3',
    `/seances?classeId=${ID}&du=2026-11-02&au=2026-11-08`,
  ])('GET %s : saisie, lecture et rôles à périmètre', async (chemin) => {
    for (const role of ['SCOLARITE', 'ADMIN', 'DGA_ETUDES', 'CHEF_SECTION', 'SECRETAIRE_DEPARTEMENT']) {
      expect(await appel(role, 'GET', chemin)).toBe(200);
    }
    for (const role of ['ENSEIGNANT', 'ETUDIANT', 'RH']) expect(await appel(role, 'GET', chemin)).toBe(403);
  });

  it('semestres et mes séances : tout compte connecté', async () => {
    expect(await appel('ETUDIANT', 'GET', '/semestres')).toBe(200);
    expect(await appel('ETUDIANT', 'GET', '/mes-seances?du=2026-11-02&au=2026-11-08')).toBe(200);
  });

  it.each([
    ['heure sans zéro', 'POST', '/creneaux', { ...place, heureDebut: '8:00', semestreId: ID, coursClasseId: ID }],
    ['heure impossible', 'POST', '/creneaux', { ...place, heureFin: '24:00', semestreId: ID, coursClasseId: ID }],
    ['jour 0', 'POST', '/creneaux', { ...place, jour: 0, semestreId: ID, coursClasseId: ID }],
    ['version absente', 'PUT', `/creneaux/${ID}`, place],
    ['date inexistante', 'POST', `/creneaux/${ID}/annulations`, { ...annulation, date: '2027-02-30' }],
    ['motif vide', 'POST', `/creneaux/${ID}/annulations`, { ...annulation, motif: '  ' }],
    ['troisième semestre', 'POST', '/semestres', { anneeId: ID, numero: 3, dateDebut: '2026-10-05', dateFin: '2027-02-13' }],
    ['date avec heure', 'PUT', `/semestres/${ID}`, { dateDebut: '2026-10-05T00:00:00Z', dateFin: '2027-02-13' }],
    ['date de séance illisible', 'DELETE', `/creneaux/${ID}/exceptions/hier`, undefined],
    ['période absente', 'GET', `/seances?classeId=${ID}`, undefined],
  ])('400 : %s', async (_cas, methode, chemin, corps) => {
    expect(await appel('SCOLARITE', methode, chemin, corps)).toBe(400);
    for (const fn of mocks) expect(fn).not.toHaveBeenCalled();
  });
});
