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
import { ReclamationsNotesModule } from './reclamations-notes.module';
import { ReclamationsNotesService } from './reclamations-notes.service';

/**
 * Câblage réel de `ReclamationsNotesModule` (N-05) : configuration injectée
 * depuis `configuration.ts`, décideurs exportés par `LotNotesModule`, garde
 * d'instruction alimenté par la configuration du circuit, ordre des routes
 * (`miennes` avant `:id`) et validation des corps, à travers une vraie
 * application HTTP. Les méthodes métier du service sont simulées.
 */
describe('Routes /reclamations-notes (N-05)', () => {
  const ID = '550e8400-e29b-41d4-a716-446655440000';
  let app: INestApplication;
  let baseUrl: string;
  let service: ReclamationsNotesService;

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
        ReclamationsNotesModule,
      ],
      providers: [
        { provide: APP_GUARD, useClass: AuthSimulee },
        { provide: APP_GUARD, useFactory: (r: Reflector) => new RolesGuard(r), inject: [Reflector] },
      ],
    })
      .overrideProvider(PrismaService)
      .useValue({})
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
    service = moduleRef.get(ReclamationsNotesService);
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    jest.restoreAllMocks();
    for (const methode of ['deposer', 'mesReclamations', 'lister', 'findOne', 'decider', 'etatLot'] as const) {
      jest.spyOn(service, methode).mockResolvedValue({} as never);
    }
  });

  function appel(chemin: string, roles: string, init: RequestInit = {}) {
    return fetch(`${baseUrl}/api/v1/reclamations-notes${chemin}`, {
      ...init,
      headers: { 'content-type': 'application/json', 'x-roles': roles, ...(init.headers ?? {}) },
    });
  }

  it('rôles d’instruction lus dans la configuration du circuit (étape Section)', () => {
    expect(service.rolesInstruction()).toEqual(['CHEF_SECTION']);
  });

  it('POST / : 201 pour un étudiant, motif nettoyé ; 403 pour ADMIN ; 400 si le corps est invalide', async () => {
    const corps = JSON.stringify({ lotId: ID, motif: '  Copie mal corrigée  ' });
    expect((await appel('', 'ETUDIANT', { method: 'POST', body: corps })).status).toBe(201);
    expect(service.deposer).toHaveBeenCalledWith({ lotId: ID, motif: 'Copie mal corrigée' }, expect.anything());

    expect((await appel('', 'ADMIN', { method: 'POST', body: corps })).status).toBe(403);
    const invalide = JSON.stringify({ lotId: ID, motif: '   ', statut: 'FONDEE' });
    expect((await appel('', 'ETUDIANT', { method: 'POST', body: invalide })).status).toBe(400);
  });

  it('GET /miennes atteint la liste de l’étudiant (et non GET /:id)', async () => {
    expect((await appel('/miennes?page=1&limit=20', 'ETUDIANT')).status).toBe(200);
    expect(service.mesReclamations).toHaveBeenCalledWith({ page: 1, limit: 20 }, expect.anything());
    expect(service.findOne).not.toHaveBeenCalled();
  });

  it('GET / : section et DGA Études admises ; enseignant, étudiant et ADMIN refusés', async () => {
    expect((await appel('?statut=DEPOSEE', 'CHEF_SECTION')).status).toBe(200);
    expect((await appel('', 'DGA_ETUDES')).status).toBe(200);
    for (const roles of ['ENSEIGNANT', 'ETUDIANT', 'ADMIN']) {
      expect((await appel('', roles)).status).toBe(403);
    }
    expect((await appel('?statut=INCONNU', 'CHEF_SECTION')).status).toBe(400);
  });

  it('GET /:id : section, DGA et étudiant admis ; ADMIN refusé ; identifiant non UUID → 400', async () => {
    for (const roles of ['CHEF_SECTION', 'DGA_ETUDES', 'ETUDIANT']) {
      expect((await appel(`/${ID}`, roles)).status).toBe(200);
    }
    expect((await appel(`/${ID}`, 'ADMIN')).status).toBe(403);
    expect((await appel('/abc', 'CHEF_SECTION')).status).toBe(400);
  });

  it('POST /:id/decision : 200 pour la section seule, décision bornée à FONDEE / NON_FONDEE', async () => {
    const corps = JSON.stringify({ decision: 'NON_FONDEE', motif: 'Note juste', version: 1 });
    expect((await appel(`/${ID}/decision`, 'CHEF_SECTION', { method: 'POST', body: corps })).status).toBe(200);
    expect(service.decider).toHaveBeenCalledWith(
      ID,
      { decision: 'NON_FONDEE', motif: 'Note juste', version: 1 },
      expect.anything(),
    );
    for (const roles of ['DGA_ETUDES', 'ETUDIANT', 'ADMIN']) {
      expect((await appel(`/${ID}/decision`, roles, { method: 'POST', body: corps })).status).toBe(403);
    }
    const invalide = JSON.stringify({ decision: 'DEPOSEE', motif: 'x', version: 1 });
    expect((await appel(`/${ID}/decision`, 'CHEF_SECTION', { method: 'POST', body: invalide })).status).toBe(
      400,
    );
  });

  it('GET /lots/:lotId/etat : Scolarité admise, ADMIN refusé', async () => {
    expect((await appel(`/lots/${ID}/etat`, 'SCOLARITE')).status).toBe(200);
    expect(service.etatLot).toHaveBeenCalledWith(ID, expect.anything());
    expect((await appel(`/lots/${ID}/etat`, 'ADMIN')).status).toBe(403);
  });
});
