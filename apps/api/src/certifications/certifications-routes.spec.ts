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
import { DocumentsModule } from '../documents/documents.module';
import { CertificatsService } from './certificats.service';
import { CertificationsModule } from './certifications.module';
import { ParticipantsService } from './participants.service';
import { SessionsService } from './sessions.service';

@Module({})
class ModuleSimule {}

/** Câblage réel du module : gardes configurables et validation, services simulés. */
describe('Routes /certifications', () => {
  const ID = '550e8400-e29b-41d4-a716-446655440000';
  let app: INestApplication;
  let baseUrl: string;
  const sessions = {
    lister: jest.fn(),
    detail: jest.fn(),
    creer: jest.fn(),
    modifier: jest.fn(),
    ajouterJournees: jest.fn(),
    retirerJournee: jest.fn(),
    presences: jest.fn(),
    relever: jest.fn(),
  };
  const participants = {
    lister: jest.fn(),
    detail: jest.fn(),
    inscrire: jest.fn(),
    modifier: jest.fn(),
    retirer: jest.fn(),
    prononcer: jest.fn(),
    annulerResultat: jest.fn(),
  };
  const certificats = { demander: jest.fn() };
  const mocks = [sessions, participants, certificats].flatMap((s) => Object.values(s));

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
        CertificationsModule,
      ],
      providers: [{ provide: APP_GUARD, useClass: AuthSimulee }],
    })
      .overrideModule(DocumentsModule)
      .useModule(ModuleSimule)
      .overrideProvider(PrismaService)
      .useValue({})
      .overrideProvider(SessionsService)
      .useValue(sessions)
      .overrideProvider(ParticipantsService)
      .useValue(participants)
      .overrideProvider(CertificatsService)
      .useValue(certificats)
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
      await fetch(`${baseUrl}/v1/certifications${chemin}`, {
        method: methode,
        headers: { 'content-type': 'application/json', 'x-roles': roles },
        body: corps === undefined ? undefined : JSON.stringify(corps),
      })
    ).status;

  const session = { intitule: 'Administration scolaire', dateDebut: '2027-01-11', dateFin: '2027-09-30' };
  const personne = { nom: 'Camara', prenom: 'Mariama', dateNaissance: '1990-05-14' };

  it.each([
    ['POST', '/sessions', { ...session, assiduiteMinimum: 80 }, 201],
    ['PUT', `/sessions/${ID}`, { ...session, version: 1 }, 200],
    ['POST', `/sessions/${ID}/journees`, { dates: ['2027-01-11', '2027-01-12'] }, 201],
    ['DELETE', `/journees/${ID}`, undefined, 200],
    ['PUT', `/journees/${ID}/presences`, { presences: [{ participantId: ID, present: false }] }, 204],
    ['POST', `/sessions/${ID}/participants`, { ...personne, telephone: '', email: ' ' }, 201],
    ['PUT', `/participants/${ID}`, { ...personne, version: 1 }, 200],
    ['DELETE', `/participants/${ID}?version=1`, undefined, 204],
    ['POST', `/participants/${ID}/resultat`, { reussi: true, version: 1 }, 200],
    ['DELETE', `/participants/${ID}/resultat?version=1`, undefined, 200],
    ['POST', `/sessions/${ID}/certificats`, undefined, 200],
  ] as const)('%s %s : gestion seulement', async (methode, chemin, corps, statut) => {
    expect(await appel('DIRECTEUR_INNOVATION', methode, chemin, corps)).toBe(statut);
    for (const role of ['ADMIN', 'DIRECTEUR_GENERAL', 'SCOLARITE', 'RESPONSABLE_IT', 'ETUDIANT']) {
      expect(await appel(role, methode, chemin, corps)).toBe(403);
    }
  });

  it.each([
    '/sessions?q=admin',
    `/sessions/${ID}`,
    `/sessions/${ID}/participants?resultat=EN_ATTENTE`,
    `/participants/${ID}`,
    `/journees/${ID}/presences?limit=100`,
  ])('GET %s : gestion et lecture', async (chemin) => {
    for (const role of ['DIRECTEUR_INNOVATION', 'DIRECTEUR_GENERAL']) expect(await appel(role, 'GET', chemin)).toBe(200);
    for (const role of ['ADMIN', 'ENSEIGNANT', 'ETUDIANT']) expect(await appel(role, 'GET', chemin)).toBe(403);
  });

  it.each([
    ['assiduité au-delà de 100', 'POST', '/sessions', { ...session, assiduiteMinimum: 101 }],
    ['date inexistante', 'POST', '/sessions', { ...session, dateFin: '2027-02-30' }],
    ['aucune journée', 'POST', `/sessions/${ID}/journees`, { dates: [] }],
    ['journée répétée', 'POST', `/sessions/${ID}/journees`, { dates: ['2027-01-11', '2027-01-11'] }],
    ['journée mal formée', 'POST', `/sessions/${ID}/journees`, { dates: ['2027-01-11', 'demain'] }],
    [
      'participant répété',
      'PUT',
      `/journees/${ID}/presences`,
      { presences: [{ participantId: ID, present: true }, { participantId: ID, present: false }] },
    ],
    ['présence absente', 'PUT', `/journees/${ID}/presences`, { presences: [{ participantId: ID }] }],
    ['nom vide', 'POST', `/sessions/${ID}/participants`, { ...personne, nom: ' ' }],
    ['champ inconnu', 'POST', `/sessions/${ID}/participants`, { ...personne, reussi: true }],
    ['version absente', 'DELETE', `/participants/${ID}`, undefined],
    ['résultat inconnu', 'GET', `/sessions/${ID}/participants?resultat=ADMIS`, undefined],
  ])('400 : %s', async (_cas, methode, chemin, corps) => {
    expect(await appel('DIRECTEUR_INNOVATION', methode, chemin, corps)).toBe(400);
    for (const fn of mocks) expect(fn).not.toHaveBeenCalled();
  });
});
