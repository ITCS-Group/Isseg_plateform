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
import { NotificationsService } from '../notifications/notifications.service';
import { LaboratoiresModule } from './laboratoires.module';
import { LaboratoiresService } from './laboratoires.service';
import { SeancesTpService } from './seances-tp.service';
import { StocksService } from './stocks.service';

@Module({ providers: [{ provide: NotificationsService, useValue: {} }], exports: [NotificationsService] })
class NotificationsSimulees {}

/** Câblage réel du module : garde configurable, chemins et validation, services simulés. */
describe('Routes /laboratoires', () => {
  const ID = '550e8400-e29b-41d4-a716-446655440000';
  let app: INestApplication;
  let baseUrl: string;
  const laboratoires = {
    lister: jest.fn(),
    detail: jest.fn(),
    creer: jest.fn(),
    modifier: jest.fn(),
    listerClasses: jest.fn(),
    listerEquipements: jest.fn(),
    creerEquipement: jest.fn(),
    modifierEquipement: jest.fn(),
    bilan: jest.fn(),
  };
  const stocks = {
    lister: jest.fn(),
    detail: jest.fn(),
    creer: jest.fn(),
    modifier: jest.fn(),
    listerMouvements: jest.fn(),
    saisir: jest.fn(),
    annuler: jest.fn(),
  };
  const seances = { lister: jest.fn(), enregistrer: jest.fn(), annuler: jest.fn() };
  const mocks = [laboratoires, stocks, seances].flatMap((s) => Object.values(s));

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
        LaboratoiresModule,
      ],
      providers: [{ provide: APP_GUARD, useClass: AuthSimulee }],
    })
      .overrideModule(NotificationsModule)
      .useModule(NotificationsSimulees)
      .overrideProvider(PrismaService)
      .useValue({ laboratoire: { count: async () => 0 } })
      .overrideProvider(LaboratoiresService)
      .useValue(laboratoires)
      .overrideProvider(StocksService)
      .useValue(stocks)
      .overrideProvider(SeancesTpService)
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

  const requete = (roles: string, methode: string, chemin: string, corps?: unknown) =>
    fetch(`${baseUrl}/v1/laboratoires${chemin}`, {
      method: methode,
      headers: { 'content-type': 'application/json', 'x-roles': roles },
      body: corps === undefined ? undefined : JSON.stringify(corps),
    });
  const appel = async (...args: Parameters<typeof requete>) => (await requete(...args)).status;

  const labo = { code: ' lab-chim ', libelle: 'Laboratoire de chimie' };
  const equipement = { designation: 'Microscope', quantite: 10, enPanne: 2 };
  const consommable = { designation: 'Éthanol', unite: 'L', seuilAlerte: '2.5' };
  const mouvement = { type: 'ENTREE', date: '2026-12-01', quantite: '5' };
  const seance = { date: '2026-12-01', debut: '08:30', fin: '10:30', intitule: 'Dosage', effectif: 24 };

  it.each([
    ['POST', '', labo, 201],
    ['PUT', `/${ID}`, { libelle: 'Chimie', actif: true, version: 1 }, 200],
  ] as const)('%s /laboratoires%s : gestion seulement', async (methode, chemin, corps, statut) => {
    expect(await appel('DGA_ETUDES', methode, chemin, corps)).toBe(statut);
    for (const role of ['ADMIN', 'DIRECTEUR_GENERAL', 'ENSEIGNANT', 'ETUDIANT']) {
      expect(await appel(role, methode, chemin, corps)).toBe(403);
    }
  });

  it('les autres routes laissent le service vérifier le responsable', async () => {
    const services: [string, string, unknown, number, jest.Mock][] = [
      ['GET', '?actif=true', undefined, 200, laboratoires.lister],
      ['GET', '/classes?q=L3', undefined, 200, laboratoires.listerClasses],
      ['GET', `/${ID}`, undefined, 200, laboratoires.detail],
      ['GET', `/${ID}/bilan?du=2026-10-01&au=2027-07-31`, undefined, 200, laboratoires.bilan],
      ['GET', `/${ID}/equipements?etat=EN_PANNE`, undefined, 200, laboratoires.listerEquipements],
      ['POST', `/${ID}/equipements`, equipement, 201, laboratoires.creerEquipement],
      ['PUT', `/equipements/${ID}`, { ...equipement, version: 1 }, 200, laboratoires.modifierEquipement],
      ['GET', `/${ID}/consommables?sousSeuil=true`, undefined, 200, stocks.lister],
      ['POST', `/${ID}/consommables`, consommable, 201, stocks.creer],
      ['GET', `/consommables/${ID}`, undefined, 200, stocks.detail],
      ['PUT', `/consommables/${ID}`, { ...consommable, version: 1 }, 200, stocks.modifier],
      ['GET', `/consommables/${ID}/mouvements?inclureAnnules=true`, undefined, 200, stocks.listerMouvements],
      ['POST', `/consommables/${ID}/mouvements`, mouvement, 201, stocks.saisir],
      ['POST', `/mouvements/${ID}/annulation`, { motif: 'Erreur' }, 200, stocks.annuler],
      ['GET', `/${ID}/seances?du=2026-12-01`, undefined, 200, seances.lister],
      ['POST', `/${ID}/seances`, seance, 201, seances.enregistrer],
      ['POST', `/seances/${ID}/annulation`, { motif: 'Erreur' }, 200, seances.annuler],
    ];
    for (const [methode, chemin, corps, statut, service] of services) {
      expect([methode, chemin, await appel('ENSEIGNANT', methode, chemin, corps)]).toEqual([methode, chemin, statut]);
      expect(service).toHaveBeenCalledTimes(1);
      expect(service.mock.calls[0]).toContainEqual({ id: 'u-1', roles: ['ENSEIGNANT'] });
    }
  });

  it('accès : ce que le menu peut proposer', async () => {
    const acces = async (role: string) => (await requete(role, 'GET', '/acces')).json();
    expect(await acces('DGA_ETUDES')).toEqual({ gestion: true, consultation: true });
    expect(await acces('DIRECTEUR_GENERAL')).toEqual({ gestion: false, consultation: true });
    expect(await acces('ADMIN')).toEqual({ gestion: false, consultation: false });
  });

  it('normalise le code et les champs facultatifs vides', async () => {
    await appel('DGA_ETUDES', 'POST', '', labo);
    expect(laboratoires.creer.mock.calls[0][0]).toEqual({ code: 'LAB-CHIM', libelle: 'Laboratoire de chimie' });
    await appel('ENSEIGNANT', 'POST', `/${ID}/equipements`, { ...equipement, observations: ' ' });
    expect(laboratoires.creerEquipement.mock.calls[0][1]).toEqual({ ...equipement, observations: null });
  });

  it.each([
    ['code invalide', 'POST', '', { ...labo, code: 'lab chimie' }],
    ['actif en texte', 'PUT', `/${ID}`, { libelle: 'Chimie', actif: 'oui', version: 1 }],
    ['quantité négative', 'POST', `/${ID}/equipements`, { ...equipement, quantite: -1 }],
    ['stock imposé', 'POST', `/${ID}/consommables`, { ...consommable, stock: '5' }],
    ['quantité en nombre', 'POST', `/consommables/${ID}/mouvements`, { ...mouvement, quantite: 5 }],
    ['quatre décimales', 'POST', `/consommables/${ID}/mouvements`, { ...mouvement, quantite: '0.0001' }],
    ['date inexistante', 'POST', `/consommables/${ID}/mouvements`, { ...mouvement, date: '2026-02-30' }],
    ['motif vide', 'POST', `/mouvements/${ID}/annulation`, { motif: ' ' }],
    ['heure invalide', 'POST', `/${ID}/seances`, { ...seance, fin: '25:00' }],
    ['effectif nul', 'POST', `/${ID}/seances`, { ...seance, effectif: 0 }],
    [
      'consommable répété',
      'POST',
      `/${ID}/seances`,
      { ...seance, consommations: [{ consommableId: ID, quantite: '1' }, { consommableId: ID, quantite: '2' }] },
    ],
    ['consommation vide', 'POST', `/${ID}/seances`, { ...seance, consommations: [null] }],
    ['bilan sans fin', 'GET', `/${ID}/bilan?du=2026-10-01`, undefined],
    ['identifiant invalide', 'GET', '/inconnu', undefined],
  ])('400 : %s', async (_cas, methode, chemin, corps) => {
    expect(await appel('DGA_ETUDES', methode, chemin, corps)).toBe(400);
    for (const fn of mocks) expect(fn).not.toHaveBeenCalled();
  });
});
