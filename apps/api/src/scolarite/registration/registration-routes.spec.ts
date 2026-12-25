import { ExecutionContext, INestApplication, ValidationPipe, VersioningType } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { RolesGuard } from '../../auth/guards/roles.guard';
import { DossierInscriptionCreationService } from './dossier-inscription-creation.service';
import { DossierInscriptionQueryService } from './dossier-inscription-query.service';
import { RegistrationWorkflowService } from './registration-workflow.service';
import { RegistrationController } from './registration.controller';

/** Lecture des dossiers : `stats` n'est pas captée par `:id`, filtres validés, rôles. */
describe('Routes GET /dossiers-inscription', () => {
  const ID = '550e8400-e29b-41d4-a716-446655440000';
  let app: INestApplication;
  let baseUrl: string;
  const lecture = { findAll: jest.fn(), findOne: jest.fn(), stats: jest.fn() };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [RegistrationController],
      providers: [
        { provide: DossierInscriptionQueryService, useValue: lecture },
        { provide: DossierInscriptionCreationService, useValue: {} },
        { provide: RegistrationWorkflowService, useValue: {} },
      ],
    }).compile();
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
    // Compte simulé : rôle lu dans l'en-tête `x-role`.
    const auth = {
      canActivate: (context: ExecutionContext) => {
        const req = context.switchToHttp().getRequest<{ headers: Record<string, string>; user: unknown }>();
        req.user = { id: 'agent-1', roles: [req.headers['x-role']] };
        return true;
      },
    };
    app.useGlobalGuards(auth, new RolesGuard(new Reflector()));
    await app.listen(0, '127.0.0.1');
    baseUrl = `${await app.getUrl()}/api/v1/dossiers-inscription`;
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    jest.clearAllMocks();
    for (const fn of Object.values(lecture)) fn.mockResolvedValue({});
  });

  const statut = async (chemin: string, role = 'SCOLARITE') =>
    (await fetch(`${baseUrl}${chemin}`, { headers: { 'x-role': role } })).status;

  it('/stats et /:id atteignent chacune leur service', async () => {
    expect(await statut('/stats')).toBe(200);
    expect(lecture.stats).toHaveBeenCalledTimes(1);
    expect(lecture.findOne).not.toHaveBeenCalled();
    expect(await statut(`/${ID}`)).toBe(200);
    expect(lecture.findOne).toHaveBeenCalledWith(ID, 'agent-1');
    expect(await statut('/abc')).toBe(400);
  });

  it('filtres validés', async () => {
    expect(await statut(`?statut=SOUMIS&typeDossier=INSCRIPTION&anneeId=${ID}&q=%20diallo%20&limit=10`)).toBe(
      200,
    );
    expect(lecture.findAll).toHaveBeenCalledWith({
      statut: 'SOUMIS',
      typeDossier: 'INSCRIPTION',
      anneeId: ID,
      q: 'diallo',
      page: 1,
      limit: 10,
    });
    expect(await statut('?statut=OUVERT')).toBe(400);
    expect(await statut('?anneeId=2026')).toBe(400);
  });

  it('réservées à SCOLARITE et ADMIN', async () => {
    expect(await statut(`/${ID}`, 'ADMIN')).toBe(200);
    for (const chemin of ['', `/${ID}`]) expect(await statut(chemin, 'ETUDIANT')).toBe(403);
  });
});
