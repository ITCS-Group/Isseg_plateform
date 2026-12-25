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
import { ImportParcoursupModule } from './import-parcoursup.module';
import { ImportParcoursupService } from './import-parcoursup.service';

/** Câblage réel du module : rôles, multipart, bornes de taille, validation. */
describe('Routes /imports-parcoursup (S-02)', () => {
  const ID = '550e8400-e29b-41d4-a716-446655440000';
  let app: INestApplication;
  let baseUrl: string;
  const service = {
    deposer: jest.fn(),
    lister: jest.fn(),
    trouver: jest.fn(),
    listerLignes: jest.fn(),
    ecarter: jest.fn(),
    valider: jest.fn(),
    appliquer: jest.fn(),
    abandonner: jest.fn(),
  };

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
        ImportParcoursupModule,
      ],
      providers: [
        { provide: APP_GUARD, useClass: AuthSimulee },
        { provide: APP_GUARD, useFactory: (r: Reflector) => new RolesGuard(r), inject: [Reflector] },
      ],
    })
      .overrideProvider(PrismaService)
      .useValue({})
      .overrideProvider(ImportParcoursupService)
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
    await app.listen(0, '127.0.0.1');
    baseUrl = await app.getUrl();
  });

  afterAll(() => app.close());

  beforeEach(() => {
    jest.clearAllMocks();
    for (const fn of Object.values(service)) fn.mockResolvedValue({ id: ID });
  });

  const appel = (chemin: string, roles: string, methode = 'GET', corps?: object) =>
    fetch(`${baseUrl}/api/v1/imports-parcoursup${chemin}`, {
      method: methode,
      headers: { 'x-roles': roles, ...(corps && { 'content-type': 'application/json' }) },
      ...(corps && { body: JSON.stringify(corps) }),
    });

  function depot(roles: string, champs: Record<string, string>, octets = 10) {
    const form = new FormData();
    form.append('fichier', new Blob(['x'.repeat(octets)], { type: 'text/csv' }), 'export.csv');
    for (const [cle, valeur] of Object.entries(champs)) form.append(cle, valeur);
    return fetch(`${baseUrl}/api/v1/imports-parcoursup`, {
      method: 'POST',
      headers: { 'x-roles': roles },
      body: form,
    });
  }

  it('dépôt : fichier et champs transmis ; classe vide ignorée', async () => {
    const res = await depot('SCOLARITE', { anneeId: ID, classeParDefautId: '' });
    expect({ statut: res.status, corps: await res.text() }).toMatchObject({ statut: 200 });
    const [fichier, dto, acteur] = service.deposer.mock.calls[0];
    expect(fichier).toMatchObject({ originalname: 'export.csv', size: 10 });
    expect(dto).toMatchObject({ anneeId: ID });
    expect(dto.classeParDefautId).toBeUndefined();
    expect(acteur).toBe('u-1');
  });

  it('dépôt refusé : année absente (400), champ inconnu (400), fichier trop lourd (413)', async () => {
    expect((await depot('SCOLARITE', {})).status).toBe(400);
    expect((await depot('SCOLARITE', { anneeId: ID, autre: 'x' })).status).toBe(400);
    expect((await depot('SCOLARITE', { anneeId: ID }, 2048 * 1024 + 1)).status).toBe(413);
    expect(service.deposer).not.toHaveBeenCalled();
  });

  it('écriture : Scolarité seule, sans passe-droit pour ADMIN', async () => {
    const ecritures: Array<[string, object?]> = [
      [`/${ID}/validation`],
      [`/${ID}/application`],
      [`/${ID}/abandon`, { motif: 'Mauvais fichier' }],
      [`/${ID}/lignes/${ID}/ecart`, { motif: 'Désistement' }],
    ];
    for (const [chemin, corps] of ecritures) {
      expect((await appel(chemin, 'SCOLARITE', 'POST', corps)).status).toBe(200);
      for (const role of ['ADMIN', 'DGA_ETUDES', 'ETUDIANT']) {
        expect((await appel(chemin, role, 'POST', corps)).status).toBe(403);
      }
    }
    expect((await depot('ADMIN', { anneeId: ID })).status).toBe(403);
    expect(service.ecarter).toHaveBeenCalledWith(ID, ID, 'Désistement', 'u-1');
  });

  it('lecture : Scolarité et administration', async () => {
    for (const chemin of ['?statut=TERMINE&page=1&limit=5', `/${ID}`, `/${ID}/lignes?statut=REJETEE`]) {
      expect((await appel(chemin, 'SCOLARITE')).status).toBe(200);
      expect((await appel(chemin, 'ADMIN')).status).toBe(200);
      expect((await appel(chemin, 'ENSEIGNANT')).status).toBe(403);
    }
    expect((await appel('?statut=INCONNU', 'SCOLARITE')).status).toBe(400);
    expect((await appel('/abc', 'SCOLARITE')).status).toBe(400);
  });

  it('motif obligatoire pour abandonner et écarter', async () => {
    expect((await appel(`/${ID}/abandon`, 'SCOLARITE', 'POST', { motif: '  ' })).status).toBe(400);
    expect((await appel(`/${ID}/lignes/${ID}/ecart`, 'SCOLARITE', 'POST', {})).status).toBe(400);
  });
});
