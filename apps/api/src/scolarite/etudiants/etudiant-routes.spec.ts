import {
  ExecutionContext,
  ForbiddenException,
  INestApplication,
  ValidationPipe,
  VersioningType,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { RolesGuard } from '../../auth/guards/roles.guard';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { RegistrationController } from '../registration/registration.controller';
import { RegularityController } from '../regularity/regularity.controller';
import { RegularityService } from '../regularity/regularity.service';
import { EtudiantController } from './etudiant.controller';
import { EtudiantService } from './etudiant.service';

/**
 * `EtudiantController` et `RegularityController` partagent le préfixe
 * `/etudiants`. On démarre une vraie application HTTP (services mockés, même
 * préfixe, versioning et ValidationPipe que main.ts) pour vérifier que chaque
 * requête atteint le bon contrôleur, quel que soit l'ordre d'enregistrement.
 */
describe('Routes /etudiants — pas de collision avec la route de régularité', () => {
  const UUID = '550e8400-e29b-41d4-a716-446655440000';
  const MATRICULE = 'ISSEG-2026-0001';

  describe.each([
    ['régularité enregistrée en premier', [RegularityController, EtudiantController]],
    ['étudiants enregistrés en premier', [EtudiantController, RegularityController]],
  ])('%s', (_libelle, controllers) => {
    let app: INestApplication;
    let baseUrl: string;
    let etudiantService: Record<string, jest.Mock>;
    let regularityService: { consultRegularity: jest.Mock };

    beforeAll(async () => {
      etudiantService = {
        findAll: jest.fn().mockResolvedValue({ data: [], meta: {} }),
        findOne: jest.fn().mockResolvedValue({ id: UUID }),
        create: jest.fn().mockResolvedValue({ id: UUID }),
        update: jest.fn().mockResolvedValue({ id: UUID }),
        mesInscriptions: jest.fn().mockResolvedValue({ data: [], meta: {} }),
      };
      regularityService = {
        consultRegularity: jest.fn().mockResolvedValue({ isRegular: true }),
      };

      const moduleRef = await Test.createTestingModule({
        controllers,
        providers: [
          { provide: EtudiantService, useValue: etudiantService },
          { provide: RegularityService, useValue: regularityService },
        ],
      }).compile();

      app = moduleRef.createNestApplication({ logger: false });
      app.use((req: { user?: { id: string } }, _res: unknown, next: () => void) => {
        req.user = { id: 'compte-1' };
        next();
      });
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
      baseUrl = `${await app.getUrl()}/api/v1`;
    });

    afterAll(async () => {
      await app.close();
    });

    beforeEach(() => {
      jest.clearAllMocks();
    });

    it('GET /etudiants/:matricule/statut-regularite atteint la régularité, pas la fiche', async () => {
      const reponse = await fetch(`${baseUrl}/etudiants/${MATRICULE}/statut-regularite`);

      expect(reponse.status).toBe(200);
      expect(regularityService.consultRegularity).toHaveBeenCalledWith(MATRICULE, { id: 'compte-1' });
      expect(etudiantService.findOne).not.toHaveBeenCalled();
    });

    it('GET /etudiants/:id (UUID) atteint la fiche étudiant', async () => {
      const reponse = await fetch(`${baseUrl}/etudiants/${UUID}`);

      expect(reponse.status).toBe(200);
      expect(etudiantService.findOne).toHaveBeenCalledWith(UUID);
      expect(regularityService.consultRegularity).not.toHaveBeenCalled();
    });

    it('GET /etudiants/:matricule (non UUID) : 400, ni fiche ni régularité', async () => {
      const reponse = await fetch(`${baseUrl}/etudiants/${MATRICULE}`);

      expect(reponse.status).toBe(400);
      expect(etudiantService.findOne).not.toHaveBeenCalled();
      expect(regularityService.consultRegularity).not.toHaveBeenCalled();
    });

    it('GET /etudiants/moi/inscriptions atteint les inscriptions du compte connecté, sans autre identifiant', async () => {
      const reponse = await fetch(`${baseUrl}/etudiants/moi/inscriptions?page=2&limit=5`);

      expect(reponse.status).toBe(200);
      expect(etudiantService.mesInscriptions).toHaveBeenCalledWith(
        'compte-1',
        expect.objectContaining({ page: 2, limit: 5 }),
      );
      expect(etudiantService.findOne).not.toHaveBeenCalled();
      expect(regularityService.consultRegularity).not.toHaveBeenCalled();

      const autre = await fetch(`${baseUrl}/etudiants/moi/inscriptions?etudiantId=${UUID}`);
      expect(autre.status).toBe(400);
    });

    it('GET /etudiants atteint la liste paginée', async () => {
      const reponse = await fetch(`${baseUrl}/etudiants?page=2&limit=5&q=dia`);

      expect(reponse.status).toBe(200);
      expect(etudiantService.findAll).toHaveBeenCalledWith(
        expect.objectContaining({ page: 2, limit: 5, q: 'dia' }),
      );
    });

    it('PATCH /etudiants/:id atteint la modification avec le DTO nettoyé', async () => {
      const reponse = await fetch(`${baseUrl}/etudiants/${UUID}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ine: '  INE-1  ' }),
      });

      expect(reponse.status).toBe(200);
      expect(etudiantService.update).toHaveBeenCalledWith(
        UUID,
        expect.objectContaining({ ine: 'INE-1' }),
        'compte-1',
      );
    });
  });
});

/**
 * RBAC : lit les VRAIES métadonnées `@Roles()` des contrôleurs, comme
 * roles.guard.spec.ts. `ADMIN` n'a aucun passe-droit implicite : il doit être
 * listé explicitement.
 */
describe('RBAC — référentiel étudiant et création de dossier', () => {
  const guard = new RolesGuard(new Reflector());

  function contexte(roles: string[], handler: object, controller: object): ExecutionContext {
    const user: AuthenticatedUser = {
      id: 'user-test',
      email: 'test@isseg.local',
      nom: 'Test',
      prenom: 'Role',
      estActif: true,
      roles,
      permissions: [],
    };
    return {
      getHandler: () => handler,
      getClass: () => controller,
      switchToHttp: () => ({ getRequest: () => ({ user }) }),
    } as unknown as ExecutionContext;
  }

  const routes: Array<[string, object, object]> = [
    ['GET /etudiants', EtudiantController.prototype.findAll, EtudiantController],
    ['GET /etudiants/:id', EtudiantController.prototype.findOne, EtudiantController],
    ['POST /etudiants', EtudiantController.prototype.create, EtudiantController],
    ['PATCH /etudiants/:id', EtudiantController.prototype.update, EtudiantController],
    ['POST /dossiers-inscription', RegistrationController.prototype.create, RegistrationController],
  ];

  describe.each(routes)('%s', (_route, handler, controller) => {
    it.each([['SCOLARITE'], ['ADMIN']])('%s : autorisé', (role) => {
      expect(guard.canActivate(contexte([role], handler, controller))).toBe(true);
    });

    it.each([['ETUDIANT'], ['BIBLIOTHECAIRE'], ['ENSEIGNANT'], ['SUPER_ADMIN']])(
      '%s : refusé (403)',
      (role) => {
        expect(() => guard.canActivate(contexte([role], handler, controller))).toThrow(
          ForbiddenException,
        );
      },
    );
  });

  describe('GET /etudiants/moi/inscriptions', () => {
    const handler = EtudiantController.prototype.mesInscriptions;

    it('ETUDIANT : autorisé', () => {
      expect(guard.canActivate(contexte(['ETUDIANT'], handler, EtudiantController))).toBe(true);
    });

    it.each([['SCOLARITE'], ['ADMIN'], ['ENSEIGNANT'], ['SUPER_ADMIN']])('%s : refusé (403)', (role) => {
      expect(() => guard.canActivate(contexte([role], handler, EtudiantController))).toThrow(ForbiddenException);
    });
  });

  it('la route de régularité reste ouverte à BIBLIOTHECAIRE (inchangée)', () => {
    expect(
      guard.canActivate(
        contexte(['BIBLIOTHECAIRE'], RegularityController.prototype.getRegularityStatus, RegularityController),
      ),
    ).toBe(true);
  });
});
