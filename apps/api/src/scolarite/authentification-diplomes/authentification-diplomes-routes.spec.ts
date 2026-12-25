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
import { AuthentificationDiplomesModule } from './authentification-diplomes.module';
import { AuthentificationDiplomesService } from './authentification-diplomes.service';

/** Câblage réel du module (S-08) : gardes configurables et validation ; service simulé. */
describe('Routes /authentifications-diplomes (S-08)', () => {
  const ID = '550e8400-e29b-41d4-a716-446655440000';
  let app: INestApplication;
  let baseUrl: string;
  const service = {
    rolesInstruction: () => ['SCOLARITE'],
    rolesLecture: () => ['SCOLARITE', 'DIRECTEUR_GENERAL'],
    creer: jest.fn(),
    lister: jest.fn(),
    detail: jest.fn(),
    joindreScan: jest.fn(),
    comparaison: jest.fn(),
    conclure: jest.fn(),
    classer: jest.fn(),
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
        AuthentificationDiplomesModule,
      ],
      providers: [
        { provide: APP_GUARD, useClass: AuthSimulee },
        { provide: APP_GUARD, useFactory: (r: Reflector) => new RolesGuard(r), inject: [Reflector] },
      ],
    })
      .overrideProvider(PrismaService)
      .useValue({})
      .overrideProvider(AuthentificationDiplomesService)
      .useValue(service)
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
    for (const fn of Object.values(service)) {
      if (jest.isMockFunction(fn)) fn.mockResolvedValue({ id: ID });
    }
  });

  async function statut(methode: string, chemin: string, roles: string, body?: unknown): Promise<number> {
    const res = await fetch(`${baseUrl}/api/v1/authentifications-diplomes${chemin}`, {
      method: methode,
      headers: { 'content-type': 'application/json', 'x-roles': roles },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return res.status;
  }

  const DEMANDE = {
    demandeur: ' Société X ',
    numero: ' dip-2026-00001 ',
    nom: 'Camara',
    prenom: 'Fatou',
    dateNaissance: '2003-01-02',
    intitule: 'Licence',
  };

  it('dépôt : 201 pour la Scolarité, textes nettoyés, numéro en majuscules', async () => {
    expect(await statut('POST', '', 'SCOLARITE', DEMANDE)).toBe(201);
    expect(service.creer).toHaveBeenCalledWith(
      { ...DEMANDE, demandeur: 'Société X', numero: 'DIP-2026-00001' },
      expect.objectContaining({ id: 'u-1' }),
    );
  });

  it.each([
    ['nom absent', { ...DEMANDE, nom: undefined }],
    ['date impossible', { ...DEMANDE, dateNaissance: '2003-02-30' }],
    ['résultat imposé au dépôt', { ...DEMANDE, resultat: 'AUTHENTIQUE' }],
  ])('dépôt : 400 (%s)', async (_cas, body) => {
    expect(await statut('POST', '', 'SCOLARITE', body)).toBe(400);
    expect(service.creer).not.toHaveBeenCalled();
  });

  it('conclusion et classement : corps validés', async () => {
    expect(
      await statut('POST', `/${ID}/conclusion`, 'SCOLARITE', {
        version: 1,
        resultat: 'falsifie',
        diplomeId: ID,
        motif: 'Mention modifiée',
      }),
    ).toBe(200);
    expect(service.conclure).toHaveBeenCalledWith(
      ID,
      { version: 1, resultat: 'FALSIFIE', diplomeId: ID, motif: 'Mention modifiée' },
      expect.anything(),
    );
    expect(await statut('POST', `/${ID}/conclusion`, 'SCOLARITE', { version: 1, resultat: 'VRAI' })).toBe(
      400,
    );
    expect(await statut('POST', `/${ID}/conclusion`, 'SCOLARITE', { resultat: 'FAUX' })).toBe(400);
    expect(await statut('POST', `/${ID}/classement`, 'SCOLARITE', { version: 1 })).toBe(400);
    expect(await statut('POST', `/${ID}/classement`, 'SCOLARITE', { version: 1, motif: 'Retirée' })).toBe(
      200,
    );
    expect(await statut('POST', `/${ID}/scan`, 'SCOLARITE', { version: 1, fichierId: ID })).toBe(200);
  });

  it('la direction consulte sans instruire ; les autres rôles, ADMIN compris, sont refusés', async () => {
    const instruction: Array<[string, string, unknown?]> = [
      ['POST', '', DEMANDE],
      ['POST', `/${ID}/scan`, { version: 1, fichierId: ID }],
      ['GET', `/${ID}/comparaison`],
      ['POST', `/${ID}/conclusion`, { version: 1, resultat: 'FAUX', motif: 'Numéro inconnu' }],
      ['POST', `/${ID}/classement`, { version: 1, motif: 'Retirée' }],
    ];
    for (const role of ['DIRECTEUR_GENERAL', 'ADMIN', 'ETUDIANT']) {
      for (const [methode, chemin, body] of instruction) {
        expect([role, methode, chemin, await statut(methode, chemin, role, body)]).toEqual([
          role,
          methode,
          chemin,
          403,
        ]);
      }
    }
    for (const chemin of ['?statut=CONCLUE&resultat=FAUX&page=1&limit=10', `/${ID}`]) {
      expect(await statut('GET', chemin, 'DIRECTEUR_GENERAL')).toBe(200);
      expect(await statut('GET', chemin, 'ETUDIANT')).toBe(403);
    }
    expect(await statut('GET', '?statut=OUVERTE', 'SCOLARITE')).toBe(400);
    expect(await statut('GET', '/abc', 'SCOLARITE')).toBe(400);
  });

  it('comparaison : diplôme facultatif, UUID exigé', async () => {
    expect(await statut('GET', `/${ID}/comparaison`, 'SCOLARITE')).toBe(200);
    expect(service.comparaison).toHaveBeenCalledWith(ID, undefined, expect.anything());
    expect(await statut('GET', `/${ID}/comparaison?diplomeId=${ID}`, 'SCOLARITE')).toBe(200);
    expect(await statut('GET', `/${ID}/comparaison?diplomeId=x`, 'SCOLARITE')).toBe(400);
  });
});
