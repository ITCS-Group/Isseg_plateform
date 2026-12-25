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
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { AuditModule } from '../common/audit/audit.module';
import configuration from '../config/configuration';
import { PrismaModule } from '../database/prisma/prisma.module';
import { PrismaService } from '../database/prisma/prisma.service';
import { NotificationsModule } from '../notifications/notifications.module';
import { StorageModule } from '../storage/storage.module';
import { MemoiresModule } from './memoires.module';
import { MemoiresService } from './memoires.service';

@Global()
@Module({})
class ModuleSimule {}

/**
 * Câblage réel de `MemoiresModule` (R-01) : ordre des routes (`sujets`,
 * `sujets-proches`, `moi`, `encadres` avant `:id`), garde de la liste et
 * validation des corps, à travers une vraie application HTTP. Service simulé.
 */
describe('Routes /memoires (R-01)', () => {
  const ID = '550e8400-e29b-41d4-a716-446655440000';
  const AUTRE = '6ba7b810-9dad-41d1-80b4-00c04fd430c8';
  let app: INestApplication;
  let baseUrl: string;
  const memoires = {
    rolesLecture: () => ['DGA_ETUDES', 'CHEF_DEPARTEMENT'],
    repertoire: jest.fn(),
    sujetsProches: jest.fn(),
    miens: jest.fn(),
    encadres: jest.fn(),
    lister: jest.fn(),
    detail: jest.fn(),
    proposer: jest.fn(),
    modifier: jest.fn(),
    deciderSujet: jest.fn(),
    changerEncadrement: jest.fn(),
    deposer: jest.fn(),
    donnerAvis: jest.fn(),
    programmer: jest.fn(),
    saisirResultat: jest.fn(),
    abandonner: jest.fn(),
  };
  const mocks = Object.values(memoires).filter((f): f is jest.Mock => jest.isMockFunction(f));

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
        MemoiresModule,
      ],
      providers: [{ provide: APP_GUARD, useClass: AuthSimulee }],
    })
      .overrideModule(StorageModule)
      .useModule(ModuleSimule)
      .overrideModule(NotificationsModule)
      .useModule(class NotificationsSimule {})
      .overrideProvider(PrismaService)
      .useValue({})
      .overrideProvider(MemoiresService)
      .useValue(memoires)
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

  const appel = (methode: string, chemin: string, corps?: unknown, roles = 'ETUDIANT') =>
    fetch(`${baseUrl}/api/v1/memoires${chemin}`, {
      method: methode,
      headers: { 'content-type': 'application/json', 'x-roles': roles },
      body: corps === undefined ? undefined : JSON.stringify(corps),
    });

  it.each([
    ['/sujets?q=lecture', 'repertoire'],
    ['/sujets-proches?sujet=Apprendre%20la%20lecture', 'sujetsProches'],
    ['/moi', 'miens'],
    ['/encadres', 'encadres'],
    [`/${ID}`, 'detail'],
  ] as const)('GET %s → %s, tout compte connecté', async (chemin, methode) => {
    expect((await appel('GET', chemin)).status).toBe(200);
    expect(memoires[methode]).toHaveBeenCalledTimes(1);
  });

  it('GET / : rôles de lecture seulement', async () => {
    expect((await appel('GET', '')).status).toBe(403);
    expect((await appel('GET', '', undefined, 'ADMIN')).status).toBe(403);
    expect(memoires.lister).not.toHaveBeenCalled();
    expect((await appel('GET', '', undefined, 'CHEF_DEPARTEMENT')).status).toBe(200);
  });

  const jury = [
    { qualite: 'PRESIDENT', personnelId: AUTRE },
    { qualite: 'RAPPORTEUR', nomExterne: 'R. Externe, Université X' },
  ];
  const soutenance = { version: 1, dateSoutenance: '2027-07-12T09:00:00Z', lieu: 'Salle 1', jury };

  it.each([
    ['POST', '', 'proposer', { sujet: 'Apprendre la lecture' }, 201],
    ['PUT', `/${ID}`, 'modifier', { version: 1, sujet: 'Apprendre la lecture' }, 200],
    ['POST', `/${ID}/decision-sujet`, 'deciderSujet', { version: 1, decision: 'VALIDE', encadrantId: AUTRE }, 200],
    ['POST', `/${ID}/encadrement`, 'changerEncadrement', { version: 1, encadrantId: AUTRE, motif: 'Départ' }, 200],
    ['POST', `/${ID}/manuscrit`, 'deposer', { version: 1, fichierId: AUTRE }, 200],
    ['POST', `/${ID}/avis-encadrant`, 'donnerAvis', { version: 1, avis: 'FAVORABLE' }, 200],
    ['POST', `/${ID}/soutenance`, 'programmer', soutenance, 200],
    ['POST', `/${ID}/resultat`, 'saisirResultat', { version: 1, resultat: 'ADMIS', fichierId: AUTRE }, 200],
    ['POST', `/${ID}/abandon`, 'abandonner', { version: 1, motif: 'Départ' }, 200],
  ] as const)('%s %s → %s', async (verbe, chemin, methode, corps, statut) => {
    expect((await appel(verbe, chemin, corps)).status).toBe(statut);
    const user = expect.objectContaining({ id: 'u-1' });
    expect(memoires[methode]).toHaveBeenCalledWith(...(methode === 'proposer' ? [corps, user] : [ID, corps, user]));
  });

  it.each([
    ['sujet trop court', '', { sujet: 'Lecture' }],
    ['statut imposé', '', { sujet: 'Apprendre la lecture', statut: 'SOUTENU' }],
    ['validation sans encadrant', `/${ID}/decision-sujet`, { version: 1, decision: 'VALIDE' }],
    ['refus sans motif', `/${ID}/decision-sujet`, { version: 1, decision: 'REFUSE' }],
    ['corrections sans motif', `/${ID}/avis-encadrant`, { version: 1, avis: 'CORRECTIONS' }],
    ['avis absent', `/${ID}/avis-encadrant`, { version: 1, motif: 'x' }],
    ['ajournement sans motif', `/${ID}/resultat`, { version: 1, resultat: 'AJOURNE', fichierId: AUTRE }],
    ['résultat sans procès-verbal', `/${ID}/resultat`, { version: 1, resultat: 'ADMIS' }],
    ['soutenance sans heure', `/${ID}/soutenance`, { ...soutenance, dateSoutenance: '2027-07-12' }],
    ['soutenance sans fuseau', `/${ID}/soutenance`, { ...soutenance, dateSoutenance: '2027-07-12T09:00:00' }],
    ['date inexistante', `/${ID}/soutenance`, { ...soutenance, dateSoutenance: '2027-02-30T09:00:00Z' }],
    ['qualité inconnue', `/${ID}/soutenance`, { ...soutenance, jury: [{ qualite: 'INVITE', nomExterne: 'X' }] }],
    ['jury vide', `/${ID}/soutenance`, { ...soutenance, jury: [] }],
    ['version absente', `/${ID}/abandon`, { motif: 'x' }],
  ])('400 : %s', async (_cas, chemin, corps) => {
    expect((await appel('POST', chemin, corps)).status).toBe(400);
    for (const fn of mocks) expect(fn).not.toHaveBeenCalled();
  });
});
