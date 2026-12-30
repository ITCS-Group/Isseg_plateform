import {
  CanActivate,
  ExecutionContext,
  INestApplication,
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
import { AdmissionMasterModule } from './admission-master.module';
import { CampagnesService } from './campagnes.service';
import { CandidaturesService } from './candidatures.service';

/** Câblage réel du module : gardes configurables et validation, services simulés. */
describe('Routes /admissions-master', () => {
  const ID = '550e8400-e29b-41d4-a716-446655440000';
  let app: INestApplication;
  let baseUrl: string;
  const campagnes = { lister: jest.fn(), detail: jest.fn(), creer: jest.fn(), modifier: jest.fn() };
  const candidatures = {
    lister: jest.fn(),
    detail: jest.fn(),
    creer: jest.fn(),
    modifier: jest.fn(),
    recevoirPiece: jest.fn(),
    retirerPiece: jest.fn(),
    recevabilite: jest.fn(),
    noter: jest.fn(),
    decider: jest.fn(),
    retirer: jest.fn(),
  };
  const mocks = [campagnes, candidatures].flatMap((s) => Object.values(s));

  class AuthSimulee implements CanActivate {
    canActivate(context: ExecutionContext): boolean {
      const req = context.switchToHttp().getRequest<{ headers: Record<string, string>; user: unknown }>();
      req.user = { id: 'u-1', roles: (req.headers['x-roles'] ?? '').split(',').filter(Boolean) };
      return true;
    }
  }

  beforeAll(async () => {
    // Décision confiée à un autre rôle que la gestion : les deux gardes se distinguent.
    process.env.ADMISSION_MASTER_ROLES_DECISION = 'DGA_RECHERCHE';
    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, load: [configuration], ignoreEnvFile: true }),
        PrismaModule,
        AuditModule,
        AdmissionMasterModule,
      ],
      providers: [{ provide: APP_GUARD, useClass: AuthSimulee }],
    })
      .overrideProvider(PrismaService)
      .useValue({})
      .overrideProvider(CampagnesService)
      .useValue(campagnes)
      .overrideProvider(CandidaturesService)
      .useValue(candidatures)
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

  afterAll(async () => {
    delete process.env.ADMISSION_MASTER_ROLES_DECISION;
    await app.close();
  });
  beforeEach(() => mocks.forEach((fn) => fn.mockReset().mockResolvedValue({ id: ID })));

  const appel = async (roles: string, methode: string, chemin: string, corps?: unknown) =>
    (
      await fetch(`${baseUrl}/v1/admissions-master${chemin}`, {
        method: methode,
        headers: { 'content-type': 'application/json', 'x-roles': roles },
        body: corps === undefined ? undefined : JSON.stringify(corps),
      })
    ).status;

  const contenu = { places: 30, dateLimite: '2026-11-30', pieces: [{ libelle: 'Licence', obligatoire: true }] };
  const identite = {
    nom: 'Camara',
    prenom: 'Mariama',
    dateNaissance: '1999-04-12',
    telephone: '+224 620 00 00 00',
    diplome: 'Licence',
  };
  const C = `/candidatures/${ID}`;

  it.each([
    ['POST', '/campagnes', { ...contenu, filiereId: ID, anneeId: ID }, 201],
    ['PUT', `/campagnes/${ID}`, { ...contenu, version: 1 }, 200],
    ['POST', `/campagnes/${ID}/candidatures`, { ...identite, email: '', fraisAcceptes: true }, 201],
    ['PUT', C, { ...identite, version: 1 }, 200],
    ['POST', `${C}/pieces`, { pieceId: ID, version: 1 }, 200],
    ['DELETE', `${C}/pieces/${ID}?version=1`, undefined, 200],
    ['POST', `${C}/recevabilite`, { recevable: true, version: 1 }, 200],
    ['POST', `${C}/notes`, { noteEcrit: 6.25, version: 1 }, 200],
    ['POST', `${C}/retrait`, { motif: 'Désistement', version: 1 }, 200],
  ] as const)('%s %s : gestion seulement', async (methode, chemin, corps, statut) => {
    expect(await appel('DGA_ETUDES', methode, chemin, corps)).toBe(statut);
    for (const role of ['ADMIN', 'DGA_RECHERCHE', 'DIRECTEUR_GENERAL', 'SCOLARITE', 'ETUDIANT']) {
      expect(await appel(role, methode, chemin, corps)).toBe(403);
    }
  });

  it('décision : son propre rôle, pas la gestion', async () => {
    const corps = { decision: 'ADMISE', version: 1 };
    expect(await appel('DGA_RECHERCHE', 'POST', `${C}/decision`, corps)).toBe(200);
    for (const role of ['ADMIN', 'DGA_ETUDES', 'DIRECTEUR_GENERAL']) {
      expect(await appel(role, 'POST', `${C}/decision`, corps)).toBe(403);
    }
  });

  it.each(['/campagnes', `/campagnes/${ID}`, `/campagnes/${ID}/candidatures?tri=moyenne&statut=RECEVABLE`, C])(
    'GET %s : gestion, décision et lecture',
    async (chemin) => {
      for (const role of ['DGA_ETUDES', 'DGA_RECHERCHE', 'DIRECTEUR_GENERAL']) {
        expect(await appel(role, 'GET', chemin)).toBe(200);
      }
      for (const role of ['ADMIN', 'SCOLARITE', 'ENSEIGNANT', 'ETUDIANT']) {
        expect(await appel(role, 'GET', chemin)).toBe(403);
      }
    },
  );

  it('un champ facultatif vide vaut « absent »', async () => {
    await appel('DGA_ETUDES', 'POST', `/campagnes/${ID}/candidatures`, { ...identite, email: ' ' });
    expect(candidatures.creer).toHaveBeenCalledWith(ID, expect.objectContaining({ email: null }), 'u-1');
  });

  it.each([
    ['aucune place', 'POST', '/campagnes', { ...contenu, places: 0, filiereId: ID, anneeId: ID }],
    ['pièce sans libellé', 'PUT', `/campagnes/${ID}`, { ...contenu, version: 1, pieces: [{ libelle: ' ', obligatoire: true }] }],
    ['date inexistante', 'POST', `/campagnes/${ID}/candidatures`, { ...identite, dateNaissance: '1999-02-30' }],
    ['téléphone en lettres', 'POST', `/campagnes/${ID}/candidatures`, { ...identite, telephone: 'inconnu' }],
    ['frais refusés', 'POST', `/campagnes/${ID}/candidatures`, { ...identite, fraisAcceptes: false }],
    ['champ inconnu', 'POST', `/campagnes/${ID}/candidatures`, { ...identite, statut: 'ADMISE' }],
    ['version absente', 'PUT', C, identite],
    ['version absente', 'DELETE', `${C}/pieces/${ID}`, undefined],
    ['note au-dessus de 10', 'POST', `${C}/notes`, { noteOral: 10.5, version: 1 }],
    ['trois décimales', 'POST', `${C}/notes`, { noteOral: 5.125, version: 1 }],
    ['retrait sans motif', 'POST', `${C}/retrait`, { motif: ' ', version: 1 }],
    ['tri inconnu', 'GET', `/campagnes/${ID}/candidatures?tri=age`, undefined],
  ])('400 : %s (%s %s)', async (_cas, methode, chemin, corps) => {
    expect(await appel('DGA_ETUDES', methode, chemin, corps)).toBe(400);
    for (const fn of mocks) expect(fn).not.toHaveBeenCalled();
  });

  it('400 : décision hors liste', async () => {
    expect(await appel('DGA_RECHERCHE', 'POST', `${C}/decision`, { decision: 'RETIREE', version: 1 })).toBe(400);
  });
});
