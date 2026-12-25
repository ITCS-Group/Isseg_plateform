import {
  CanActivate,
  ExecutionContext,
  INestApplication,
  ValidationPipe,
  VersioningType,
} from '@nestjs/common';
import { APP_GUARD, Reflector } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { RolesGuard } from '../../auth/guards/roles.guard';
import { DemandesDocumentsController } from './demandes-documents.controller';
import { DemandesDocumentsService } from './demandes-documents.service';
import { DiplomesController } from './diplomes.controller';
import { DiplomesService } from './diplomes.service';
import {
  AnnulationDiplomeGuard,
  ElaborationDiplomeGuard,
  InstructionDemandeGuard,
  LectureDemandeGuard,
  ListeDiplomesGuard,
  SignatureDirectionDiplomeGuard,
} from './documents-officiels.guards';

/**
 * Routes des documents officiels (S-05) : gardes à rôles configurables,
 * routes `mes-*` réservées à l'étudiant et placées avant `:id`, validation
 * des corps. Services simulés.
 */
describe('Routes /demandes-documents et /diplomes (S-05)', () => {
  const ID = '550e8400-e29b-41d4-a716-446655440000';
  const ANNEE = '3f1c2a4e-5b6d-4e7f-8a9b-0c1d2e3f4a5b';
  let app: INestApplication;
  let baseUrl: string;
  const demandes = {
    rolesInstruction: () => ['SCOLARITE'],
    rolesLecture: () => ['SCOLARITE', 'ADMIN'],
    creer: jest.fn(),
    creerPourMoi: jest.fn(),
    lister: jest.fn(),
    miennes: jest.fn(),
    detail: jest.fn(),
    constaterConformite: jest.fn(),
    constaterPaiement: jest.fn(),
    generer: jest.fn(),
    delivrer: jest.fn(),
    rejeter: jest.fn(),
    annuler: jest.fn(),
  };
  const diplomes = {
    rolesElaboration: () => ['SCOLARITE'],
    rolesSignatureDirection: () => ['DIRECTEUR_GENERAL'],
    rolesAnnulation: () => ['SCOLARITE'],
    rolesListe: () => ['SCOLARITE', 'DIRECTEUR_GENERAL', 'CHEF_DEPARTEMENT'],
    elaborer: jest.fn(),
    lister: jest.fn(),
    miens: jest.fn(),
    detail: jest.fn(),
    signerDepartement: jest.fn(),
    signerDirection: jest.fn(),
    rejeter: jest.fn(),
    delivrer: jest.fn(),
    annuler: jest.fn(),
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
      controllers: [DemandesDocumentsController, DiplomesController],
      providers: [
        { provide: DemandesDocumentsService, useValue: demandes },
        { provide: DiplomesService, useValue: diplomes },
        InstructionDemandeGuard,
        LectureDemandeGuard,
        ElaborationDiplomeGuard,
        SignatureDirectionDiplomeGuard,
        AnnulationDiplomeGuard,
        ListeDiplomesGuard,
        { provide: APP_GUARD, useClass: AuthSimulee },
        { provide: APP_GUARD, useFactory: (r: Reflector) => new RolesGuard(r), inject: [Reflector] },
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
    await app.listen(0);
    baseUrl = (await app.getUrl()).replace('[::1]', 'localhost');
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    jest.clearAllMocks();
    for (const service of [demandes, diplomes]) {
      for (const fn of Object.values(service)) {
        if (jest.isMockFunction(fn)) fn.mockResolvedValue({ id: ID });
      }
    }
  });

  function appel(chemin: string, roles: string, init: RequestInit = {}) {
    return fetch(`${baseUrl}/api/v1${chemin}`, {
      ...init,
      headers: { 'content-type': 'application/json', 'x-roles': roles, ...(init.headers ?? {}) },
    });
  }
  const post = (chemin: string, roles: string, body: unknown) =>
    appel(chemin, roles, { method: 'POST', body: JSON.stringify(body) });

  describe('/demandes-documents', () => {
    it('POST / : Scolarité (type en majuscules, textes nettoyés) ; 403 sinon', async () => {
      const body = {
        type: 'certificat_scolarite',
        anneeId: ANNEE,
        matricule: ' ISSEG-1 ',
        motifDemande: ' Bourse ',
      };
      expect((await post('/demandes-documents', 'SCOLARITE', body)).status).toBe(201);
      expect(demandes.creer).toHaveBeenCalledWith(
        { type: 'CERTIFICAT_SCOLARITE', anneeId: ANNEE, matricule: 'ISSEG-1', motifDemande: 'Bourse' },
        expect.objectContaining({ roles: ['SCOLARITE'] }),
      );
      for (const roles of ['ADMIN', 'ETUDIANT']) {
        expect((await post('/demandes-documents', roles, body)).status).toBe(403);
      }
    });

    it.each([
      ['type inconnu', { type: 'DIPLOME', anneeId: ANNEE }],
      ['bulletin non produit', { type: 'RELEVE_BULLETIN', anneeId: ANNEE }],
      ['année non UUID', { type: 'ATTESTATION_NIVEAU', anneeId: '2026' }],
      ['matricule fourni', { type: 'ATTESTATION_NIVEAU', anneeId: ANNEE, matricule: 'X' }],
    ])('POST /mes-demandes : 400 (%s)', async (_cas, body) => {
      expect((await post('/demandes-documents/mes-demandes', 'ETUDIANT', body)).status).toBe(400);
      expect(demandes.creerPourMoi).not.toHaveBeenCalled();
    });

    it('mes-demandes : étudiant seulement, sans passer par /:id', async () => {
      const body = { type: 'ATTESTATION_INSCRIPTION', anneeId: ANNEE };
      expect((await post('/demandes-documents/mes-demandes', 'ETUDIANT', body)).status).toBe(201);
      expect((await post('/demandes-documents/mes-demandes', 'SCOLARITE', body)).status).toBe(403);
      expect((await appel('/demandes-documents/mes-demandes?statut=DEPOSEE', 'ETUDIANT')).status).toBe(200);
      expect(demandes.miennes).toHaveBeenCalled();
      expect(demandes.detail).not.toHaveBeenCalled();
    });

    it('GET / : rôles de lecture, filtres validés ; ETUDIANT refusé', async () => {
      expect(
        (await appel(`/demandes-documents?statut=CONFORME&type=CERTIFICAT_SCOLARITE&q=Bah`, 'ADMIN')).status,
      ).toBe(200);
      expect(demandes.lister).toHaveBeenCalledWith({
        statut: 'CONFORME',
        type: 'CERTIFICAT_SCOLARITE',
        q: 'Bah',
        page: 1,
        limit: 20,
      });
      expect((await appel('/demandes-documents?statut=PERDUE', 'SCOLARITE')).status).toBe(400);
      expect((await appel('/demandes-documents', 'ETUDIANT')).status).toBe(403);
    });

    it('GET /:id : tout compte connecté, contrôle par le service ; non UUID → 400', async () => {
      expect((await appel(`/demandes-documents/${ID}`, 'ETUDIANT')).status).toBe(200);
      expect((await appel('/demandes-documents/abc', 'SCOLARITE')).status).toBe(400);
    });

    it('instruction : Scolarité seulement, corps validés', async () => {
      expect((await post(`/demandes-documents/${ID}/conformite`, 'SCOLARITE', { version: 1 })).status).toBe(
        200,
      );
      const paiement = {
        version: 2,
        referenceRecu: ' q 2026 12 ',
        datePaiement: '2026-12-20',
        montant: 5000,
      };
      expect((await post(`/demandes-documents/${ID}/paiement`, 'SCOLARITE', paiement)).status).toBe(200);
      expect(demandes.constaterPaiement).toHaveBeenCalledWith(
        ID,
        { version: 2, referenceRecu: 'Q202612', datePaiement: '2026-12-20', montant: 5000 },
        expect.anything(),
      );
      expect(
        (
          await post(`/demandes-documents/${ID}/paiement`, 'SCOLARITE', {
            ...paiement,
            datePaiement: '20/12/2026',
          })
        ).status,
      ).toBe(400);
      expect((await post(`/demandes-documents/${ID}/generation`, 'SCOLARITE', { version: 3 })).status).toBe(
        200,
      );
      expect(
        (
          await post(`/demandes-documents/${ID}/delivrance`, 'SCOLARITE', {
            version: 4,
            remisA: ' Fatou Camara ',
          })
        ).status,
      ).toBe(200);
      expect(demandes.delivrer).toHaveBeenCalledWith(
        ID,
        { version: 4, remisA: 'Fatou Camara' },
        expect.anything(),
      );
      expect((await post(`/demandes-documents/${ID}/delivrance`, 'SCOLARITE', { version: 4 })).status).toBe(
        400,
      );
      expect(
        (await post(`/demandes-documents/${ID}/rejet`, 'SCOLARITE', { version: 1, motif: '   ' })).status,
      ).toBe(400);
      for (const roles of ['ADMIN', 'ETUDIANT']) {
        expect(
          (await post(`/demandes-documents/${ID}/rejet`, roles, { version: 1, motif: 'x' })).status,
        ).toBe(403);
      }
      expect(demandes.rejeter).not.toHaveBeenCalled();
    });
  });

  it.each([
    ['/demandes-documents', demandes],
    ['/diplomes', diplomes],
  ])('POST %s/:id/annulation : Scolarité seulement, motif obligatoire', async (base, service) => {
    const chemin = `${base}/${ID}/annulation`;
    expect((await post(chemin, 'SCOLARITE', { version: 5, motif: '  ' })).status).toBe(400);
    expect((await post(chemin, 'SCOLARITE', { motif: 'Identité erronée' })).status).toBe(400);
    for (const roles of ['ADMIN', 'ETUDIANT', 'CHEF_DEPARTEMENT', 'DIRECTEUR_GENERAL']) {
      expect((await post(chemin, roles, { version: 5, motif: 'Identité erronée' })).status).toBe(403);
    }
    expect(service.annuler).not.toHaveBeenCalled();
    expect((await post(chemin, 'SCOLARITE', { version: 5, motif: ' Identité erronée ' })).status).toBe(200);
    expect(service.annuler).toHaveBeenCalledWith(
      ID,
      { version: 5, motif: 'Identité erronée' },
      expect.objectContaining({ roles: ['SCOLARITE'] }),
    );
  });

  describe('/diplomes', () => {
    const ELABORATION = { matricule: 'ISSEG-1', anneeId: ANNEE, intitule: ' Licence professionnelle ' };

    it('POST / : élaboration par la Scolarité seulement', async () => {
      expect((await post('/diplomes', 'SCOLARITE', ELABORATION)).status).toBe(201);
      expect(diplomes.elaborer).toHaveBeenCalledWith(
        { matricule: 'ISSEG-1', anneeId: ANNEE, intitule: 'Licence professionnelle' },
        expect.anything(),
      );
      for (const roles of ['DIRECTEUR_GENERAL', 'CHEF_DEPARTEMENT']) {
        expect((await post('/diplomes', roles, ELABORATION)).status).toBe(403);
      }
    });

    it('signatures : chef de département puis direction, chacun sa route', async () => {
      expect(
        (await post(`/diplomes/${ID}/signature-departement`, 'CHEF_DEPARTEMENT', { version: 1 })).status,
      ).toBe(200);
      expect(
        (await post(`/diplomes/${ID}/signature-departement`, 'DIRECTEUR_GENERAL', { version: 1 })).status,
      ).toBe(403);
      expect(
        (await post(`/diplomes/${ID}/signature-direction`, 'DIRECTEUR_GENERAL', { version: 2 })).status,
      ).toBe(200);
      expect(
        (await post(`/diplomes/${ID}/signature-direction`, 'CHEF_DEPARTEMENT', { version: 2 })).status,
      ).toBe(403);
      expect((await post(`/diplomes/${ID}/signature-direction`, 'DIRECTEUR_GENERAL', {})).status).toBe(400);
      expect(diplomes.signerDepartement).toHaveBeenCalledTimes(1);
      expect(diplomes.signerDirection).toHaveBeenCalledTimes(1);
    });

    it('liste : rôles de lecture et chef de département ; étudiant par /mes-diplomes', async () => {
      expect((await appel('/diplomes?statut=ELABORE', 'CHEF_DEPARTEMENT')).status).toBe(200);
      expect((await appel('/diplomes', 'ETUDIANT')).status).toBe(403);
      expect((await appel('/diplomes/mes-diplomes', 'ETUDIANT')).status).toBe(200);
      expect(diplomes.miens).toHaveBeenCalled();
      expect(diplomes.detail).not.toHaveBeenCalled();
    });

    it('rejet : tout compte connecté, contrôle par le service ; délivrance : Scolarité', async () => {
      expect(
        (await post(`/diplomes/${ID}/rejet`, 'CHEF_DEPARTEMENT', { version: 1, motif: 'Erreur' })).status,
      ).toBe(200);
      expect(
        (await post(`/diplomes/${ID}/delivrance`, 'SCOLARITE', { version: 3, remisA: 'Le titulaire' }))
          .status,
      ).toBe(200);
      expect(
        (
          await post(`/diplomes/${ID}/delivrance`, 'DIRECTEUR_GENERAL', {
            version: 3,
            remisA: 'Le titulaire',
          })
        ).status,
      ).toBe(403);
    });
  });
});
