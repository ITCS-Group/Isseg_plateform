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
import { LotNotesModule } from './lot-notes.module';
import { LotNotesService } from './lot-notes.service';
import { PresentationNotesService } from './presentation-notes.service';
import { PublicationNotesService } from './publication-notes.service';
import { TransitionsLotNotesService } from './transitions-lot-notes.service';

/**
 * Câblage réel de `LotNotesModule` (N-03) : configuration du circuit injectée
 * depuis `configuration.ts`, garde des décideurs, ordre des routes
 * (`a-decider` avant `:id`) et validation du corps d'une décision, à travers
 * une vraie application HTTP. Les services métier et Prisma sont simulés.
 */
describe('Routes /lots-notes, /resultats et /presentations-notes (N-02b, N-03, N-04)', () => {
  const LOT_ID = '550e8400-e29b-41d4-a716-446655440000';
  const REPONSE_ID = '6fa459ea-ee8a-3ca4-894e-db77e160355e';
  let app: INestApplication;
  let baseUrl: string;
  const lots = { findADecider: jest.fn(), findOne: jest.fn() };
  const transitions = { decider: jest.fn() };
  const publication = { depot: jest.fn(), depots: jest.fn(), resultatsEtudiant: jest.fn() };
  const presentation = {
    etat: jest.fn(),
    traiterContestation: jest.fn(),
    mesPresentations: jest.fn(),
    repondre: jest.fn(),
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
        LotNotesModule,
      ],
      providers: [
        { provide: APP_GUARD, useClass: AuthSimulee },
        { provide: APP_GUARD, useFactory: (r: Reflector) => new RolesGuard(r), inject: [Reflector] },
      ],
    })
      .overrideProvider(PrismaService)
      .useValue({})
      .overrideProvider(LotNotesService)
      .useValue(lots)
      .overrideProvider(TransitionsLotNotesService)
      .useValue(transitions)
      .overrideProvider(PublicationNotesService)
      .useValue(publication)
      .overrideProvider(PresentationNotesService)
      .useValue(presentation)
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
    lots.findADecider.mockResolvedValue({ data: [], meta: {} });
    transitions.decider.mockResolvedValue({ id: LOT_ID });
    publication.depot.mockResolvedValue({ data: [] });
    publication.depots.mockResolvedValue({ data: [], meta: {} });
    publication.resultatsEtudiant.mockResolvedValue({ data: [] });
    presentation.etat.mockResolvedValue({ data: [] });
    presentation.traiterContestation.mockResolvedValue({ reponseId: REPONSE_ID });
    presentation.mesPresentations.mockResolvedValue({ data: [] });
    presentation.repondre.mockResolvedValue({ reponseId: REPONSE_ID });
  });

  function appel(chemin: string, roles: string, init: RequestInit = {}) {
    return fetch(`${baseUrl}/api/v1/lots-notes${chemin}`, {
      ...init,
      headers: { 'content-type': 'application/json', 'x-roles': roles, ...(init.headers ?? {}) },
    });
  }

  it('GET /a-decider atteint la liste à décider (et non GET /:id)', async () => {
    const res = await appel('/a-decider?page=1&limit=20', 'CHEF_SECTION');
    expect(res.status).toBe(200);
    expect(lots.findADecider).toHaveBeenCalledWith({ page: 1, limit: 20 }, expect.anything());
    expect(lots.findOne).not.toHaveBeenCalled();
  });

  it('GET /a-decider : 403 pour un compte sans rôle décideur configuré (ADMIN compris)', async () => {
    expect((await appel('/a-decider', 'ADMIN')).status).toBe(403);
    expect((await appel('/a-decider', 'SCOLARITE')).status).toBe(403);
  });

  it('POST /:id/decisions : 200 et délégation au service des transitions', async () => {
    const res = await appel(`/${LOT_ID}/decisions`, 'DIRECTEUR_GENERAL', {
      method: 'POST',
      body: JSON.stringify({ decision: 'RENVOYE', motif: 'À revoir', version: 4 }),
    });
    expect(res.status).toBe(200);
    expect(transitions.decider).toHaveBeenCalledWith(
      LOT_ID,
      { decision: 'RENVOYE', motif: 'À revoir', version: 4 },
      expect.objectContaining({ roles: ['DIRECTEUR_GENERAL'] }),
    );
  });

  it('POST /:id/decisions : 400 sans motif pour un rejet, ou avec un champ inconnu', async () => {
    const sansMotif = await appel(`/${LOT_ID}/decisions`, 'CHEF_SECTION', {
      method: 'POST',
      body: JSON.stringify({ decision: 'REJETE', version: 1 }),
    });
    const champInconnu = await appel(`/${LOT_ID}/decisions`, 'CHEF_SECTION', {
      method: 'POST',
      body: JSON.stringify({ decision: 'APPROUVE', version: 1, etapeCourante: 'PUBLIE' }),
    });
    expect(sansMotif.status).toBe(400);
    expect(champInconnu.status).toBe(400);
    expect(transitions.decider).not.toHaveBeenCalled();
  });

  it('POST /:id/decisions : 403 sans rôle décideur, 400 sur un identifiant non UUID', async () => {
    const body = JSON.stringify({ decision: 'APPROUVE', version: 1 });
    expect((await appel(`/${LOT_ID}/decisions`, 'ADMIN', { method: 'POST', body })).status).toBe(403);
    expect((await appel('/pas-un-uuid/decisions', 'ENSEIGNANT', { method: 'POST', body })).status).toBe(400);
  });

  it('GET /:id/depot : SCOLARITE et SECRETAIRE_DEPARTEMENT admis, ETUDIANT refusé (N-04)', async () => {
    expect((await appel(`/${LOT_ID}/depot?page=2&limit=10`, 'SCOLARITE')).status).toBe(200);
    expect(publication.depot).toHaveBeenCalledWith(
      LOT_ID,
      { page: 2, limit: 10 },
      expect.objectContaining({ roles: ['SCOLARITE'] }),
    );
    expect((await appel(`/${LOT_ID}/depot`, 'SECRETAIRE_DEPARTEMENT')).status).toBe(200);
    expect((await appel(`/${LOT_ID}/depot`, 'ETUDIANT')).status).toBe(403);
    expect(lots.findOne).not.toHaveBeenCalled();
  });

  it('GET /depots : liste des dépôts (et non GET /:id), filtres validés, ETUDIANT refusé (N-04)', async () => {
    const annee = '7d793037-a076-4a5b-8b5e-3f1a2c4d5e6f';
    const res = await appel(`/depots?page=1&limit=20&anneeId=${annee}&session=NORMALE&q=%20psycho%20`, 'SCOLARITE');
    expect(res.status).toBe(200);
    expect(publication.depots).toHaveBeenCalledWith(
      { page: 1, limit: 20, anneeId: annee, session: 'NORMALE', q: 'psycho' },
      expect.objectContaining({ roles: ['SCOLARITE'] }),
    );
    expect((await appel('/depots', 'SECRETAIRE_DEPARTEMENT')).status).toBe(200);
    expect((await appel('/depots', 'ETUDIANT')).status).toBe(403);
    expect((await appel('/depots', 'BIBLIOTHECAIRE')).status).toBe(403);
    expect((await appel('/depots?session=ETE', 'SCOLARITE')).status).toBe(400);
    expect((await appel('/depots?etape=SECTION', 'SCOLARITE')).status).toBe(400);
    expect((await appel('/depots?limit=500', 'SCOLARITE')).status).toBe(400);
    expect(lots.findOne).not.toHaveBeenCalled();
  });

  it('GET /resultats : réservé à ETUDIANT (N-04)', async () => {
    const resultats = (roles: string) =>
      fetch(`${baseUrl}/api/v1/resultats?page=1&limit=20`, { headers: { 'x-roles': roles } });
    expect((await resultats('ETUDIANT')).status).toBe(200);
    expect(publication.resultatsEtudiant).toHaveBeenCalledWith(
      { page: 1, limit: 20 },
      expect.objectContaining({ roles: ['ETUDIANT'] }),
    );
    expect((await resultats('ADMIN')).status).toBe(403);
    expect((await resultats('ENSEIGNANT')).status).toBe(403);
  });

  it('GET /:id/presentation : encadrement et enseignant admis, filtre validé, ETUDIANT refusé (N-02b)', async () => {
    const res = await appel(`/${LOT_ID}/presentation?page=1&limit=10&reponse=CONTESTE`, 'CHEF_SECTION');
    expect(res.status).toBe(200);
    expect(presentation.etat).toHaveBeenCalledWith(
      LOT_ID,
      { page: 1, limit: 10, reponse: 'CONTESTE' },
      expect.objectContaining({ roles: ['CHEF_SECTION'] }),
    );
    for (const role of ['ENSEIGNANT', 'SECRETAIRE_DEPARTEMENT', 'CHEF_DEPARTEMENT', 'DGA_ETUDES', 'ADMIN']) {
      expect((await appel(`/${LOT_ID}/presentation`, role)).status).toBe(200);
    }
    expect((await appel(`/${LOT_ID}/presentation`, 'ETUDIANT')).status).toBe(403);
    expect((await appel(`/${LOT_ID}/presentation`, 'SCOLARITE')).status).toBe(403);
    expect((await appel(`/${LOT_ID}/presentation?reponse=ACCEPTE`, 'ENSEIGNANT')).status).toBe(400);
    expect(lots.findOne).not.toHaveBeenCalled();
  });

  it('POST /:id/presentation/contestations/:id/traitement : ENSEIGNANT seul, corps validé (N-02b)', async () => {
    const chemin = `/${LOT_ID}/presentation/contestations/${REPONSE_ID}/traitement`;
    const body = JSON.stringify({ traitement: ' Note corrigée. ' });

    const res = await appel(chemin, 'ENSEIGNANT', { method: 'POST', body });
    expect(res.status).toBe(200);
    expect(presentation.traiterContestation).toHaveBeenCalledWith(
      LOT_ID,
      REPONSE_ID,
      { traitement: 'Note corrigée.' },
      expect.objectContaining({ roles: ['ENSEIGNANT'] }),
    );
    expect((await appel(chemin, 'ADMIN', { method: 'POST', body })).status).toBe(403);
    expect((await appel(chemin, 'CHEF_SECTION', { method: 'POST', body })).status).toBe(403);
    expect(
      (await appel(chemin, 'ENSEIGNANT', { method: 'POST', body: JSON.stringify({ traitement: ' ' }) })).status,
    ).toBe(400);
    expect(
      (await appel(`/${LOT_ID}/presentation/contestations/pas-un-uuid/traitement`, 'ENSEIGNANT', {
        method: 'POST',
        body,
      })).status,
    ).toBe(400);
    expect(presentation.traiterContestation).toHaveBeenCalledTimes(1);
  });

  it('/presentations-notes : réservé à ETUDIANT, réponse validée (N-02b)', async () => {
    const etudiant = (chemin: string, roles: string, init: RequestInit = {}) =>
      fetch(`${baseUrl}/api/v1/presentations-notes${chemin}`, {
        ...init,
        headers: { 'content-type': 'application/json', 'x-roles': roles },
      });

    expect((await etudiant('?page=1&limit=20', 'ETUDIANT')).status).toBe(200);
    expect(presentation.mesPresentations).toHaveBeenCalledWith(
      { page: 1, limit: 20 },
      expect.objectContaining({ roles: ['ETUDIANT'] }),
    );
    expect((await etudiant('', 'ADMIN')).status).toBe(403);
    expect((await etudiant('', 'ENSEIGNANT')).status).toBe(403);

    const contester = JSON.stringify({ reponse: 'CONTESTE', motif: 'Note de TP oubliée' });
    const res = await etudiant(`/${REPONSE_ID}/reponse`, 'ETUDIANT', { method: 'POST', body: contester });
    expect(res.status).toBe(200);
    expect(presentation.repondre).toHaveBeenCalledWith(
      REPONSE_ID,
      { reponse: 'CONTESTE', motif: 'Note de TP oubliée' },
      expect.objectContaining({ roles: ['ETUDIANT'] }),
    );
    const repondre = async (roles: string, body: unknown) =>
      (await etudiant(`/${REPONSE_ID}/reponse`, roles, { method: 'POST', body: JSON.stringify(body) })).status;
    expect(await repondre('ETUDIANT', { reponse: 'CONTESTE' })).toBe(400);
    expect(await repondre('ETUDIANT', { reponse: 'SANS_REACTION' })).toBe(400);
    expect(await repondre('ENSEIGNANT', { reponse: 'CONTESTE', motif: 'Note de TP oubliée' })).toBe(403);
    expect(presentation.repondre).toHaveBeenCalledTimes(1);
  });
});
