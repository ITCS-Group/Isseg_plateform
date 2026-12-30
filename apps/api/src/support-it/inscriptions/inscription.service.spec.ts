import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { Prisma, StatutDocumentGenere, StatutInscriptionCoursSupportIT } from '@prisma/client';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import type { AttestationService } from '../attestations/attestation.service';
import { AuditService } from '../../common/audit/audit.service';
import { InscriptionCoursSupportITService } from './inscription.service';

interface PrismaMock {
  coursSupportIT: { findUnique: jest.Mock };
  inscriptionCoursSupportIT: {
    create: jest.Mock;
    findMany: jest.Mock;
    count: jest.Mock;
    findUnique: jest.Mock;
    update: jest.Mock;
  };
  evaluationSupportIT: { findUnique: jest.Mock; create: jest.Mock };
  $transaction: jest.Mock;
  $queryRaw: jest.Mock;
  auditLog: { create: jest.Mock };
}

const COURS = { id: 'cours-1', titre: 'Bureautique niveau 1' };

const INSCRIPTION_ROW = {
  id: 'insc-1',
  participantId: 'user-1',
  coursId: 'cours-1',
  statut: StatutInscriptionCoursSupportIT.EN_COURS,
  progression: 0,
  createdAt: new Date(),
  updatedAt: new Date(),
  cours: COURS,
  participant: { nom: 'Bah', prenom: 'Mamadou' },
  evaluation: null,
};

const ATTESTATION = {
  documentId: 'doc-1',
  numero: 'ATT-IT-2026-00001',
  statut: StatutDocumentGenere.GENERE,
  demandeLe: new Date(),
  fichierId: 'fichier-1',
  revoqueLe: null,
};

function makeUser(overrides: Partial<AuthenticatedUser> = {}): AuthenticatedUser {
  return {
    id: 'user-1',
    email: 'u@isseg.local',
    nom: 'Test',
    prenom: 'User',
    estActif: true,
    roles: ['ENSEIGNANT'],
    permissions: [],
    ...overrides,
  };
}

/** Acteur des mutations. Prisma est mocké : aucune contrainte de clé étrangère. */
const acteurId = 'acteur-1';

describe('InscriptionCoursSupportITService', () => {
  let service: InscriptionCoursSupportITService;
  let audit: AuditService;
  let prisma: PrismaMock;
  let attestationService: jest.Mocked<Pick<AttestationService, 'registreDisponible' | 'demander' | 'dernieres'>>;

  beforeEach(() => {
    prisma = {
      coursSupportIT: { findUnique: jest.fn().mockResolvedValue(COURS) },
      inscriptionCoursSupportIT: {
        create: jest.fn().mockResolvedValue(INSCRIPTION_ROW),
        findMany: jest.fn().mockResolvedValue([INSCRIPTION_ROW]),
        count: jest.fn().mockResolvedValue(1),
        findUnique: jest.fn().mockResolvedValue({
          ...INSCRIPTION_ROW,
          cours: { titre: 'Bureautique niveau 1', niveau: 'Débutant' },
          participant: { nom: 'Bah', prenom: 'Mamadou' },
        }),
        update: jest.fn(),
      },
      evaluationSupportIT: {
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({
          id: 'eval-1',
          inscriptionId: 'insc-1',
          note: 15,
          date: new Date(),
          statutReussite: true,
        }),
      },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
      $queryRaw: jest.fn().mockResolvedValue([]),
      $transaction: jest.fn((cb: (tx: unknown) => unknown) => cb(prisma)),
    };
    attestationService = {
      registreDisponible: jest.fn().mockResolvedValue(true),
      demander: jest.fn().mockResolvedValue({ numeroReference: 'ATT-IT-2026-00001', documentId: 'doc-1' }),
      dernieres: jest.fn().mockResolvedValue(new Map()),
    };
    audit = new AuditService();
    jest.spyOn(audit, 'record');
    service = new InscriptionCoursSupportITService(prisma as never, attestationService as never, audit);
  });

  describe('enroll', () => {
    it('cours introuvable → NotFoundException', async () => {
      prisma.coursSupportIT.findUnique.mockResolvedValue(null);
      await expect(service.enroll('cours-x', 'user-1', acteurId)).rejects.toBeInstanceOf(NotFoundException);
    });

    it('déjà inscrit (P2002) → ConflictException', async () => {
      prisma.inscriptionCoursSupportIT.create.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('duplicate', { code: 'P2002', clientVersion: 'x' }),
      );
      await expect(service.enroll('cours-1', 'user-1', acteurId)).rejects.toBeInstanceOf(ConflictException);
    });

    it('inscription réussie', async () => {
      const result = await service.enroll('cours-1', 'user-1', acteurId);
      expect(result.id).toBe('insc-1');
      expect(result.coursTitre).toBe('Bureautique niveau 1');
      expect(result).toMatchObject({ participantNom: 'Bah', participantPrenom: 'Mamadou' });
    });
  });

  describe('findAll', () => {
    const PAGE_1 = { page: 1, limit: 20 };

    it('participant → filtre sur son propre id', async () => {
      await service.findAll(PAGE_1, makeUser());
      expect(prisma.inscriptionCoursSupportIT.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { participantId: 'user-1' } }),
      );
    });

    it('RESPONSABLE_IT → pas de filtre', async () => {
      await service.findAll(PAGE_1, makeUser({ roles: ['RESPONSABLE_IT'] }));
      expect(prisma.inscriptionCoursSupportIT.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: {} }),
      );
    });

    it('pagine avec skip/take et renvoie meta', async () => {
      prisma.inscriptionCoursSupportIT.count.mockResolvedValue(1);
      const result = await service.findAll(PAGE_1, makeUser());
      expect(prisma.inscriptionCoursSupportIT.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ skip: 0, take: 20 }),
      );
      expect(result.meta).toEqual({ total: 1, page: 1, limit: 20, totalPages: 1 });
    });
  });

  describe('findOne', () => {
    it('introuvable → NotFoundException', async () => {
      prisma.inscriptionCoursSupportIT.findUnique.mockResolvedValue(null);
      await expect(service.findOne('missing', makeUser())).rejects.toBeInstanceOf(NotFoundException);
    });

    it('autre participant, non unscoped → ForbiddenException', async () => {
      await expect(service.findOne('insc-1', makeUser({ id: 'autre-user' }))).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    });
  });

  describe('evaluer', () => {
    it('inscription introuvable → NotFoundException', async () => {
      prisma.inscriptionCoursSupportIT.findUnique.mockResolvedValue(null);
      await expect(service.evaluer('missing', { note: 15, statutReussite: true }, acteurId)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('déjà évaluée → ConflictException', async () => {
      prisma.evaluationSupportIT.findUnique.mockResolvedValue({ id: 'eval-existing' });
      await expect(service.evaluer('insc-1', { note: 15, statutReussite: true }, acteurId)).rejects.toBeInstanceOf(
        ConflictException,
      );
    });

    it('réussite → attestation générée dans la réponse', async () => {
      const result = await service.evaluer('insc-1', { note: 16, statutReussite: true }, acteurId);
      expect(result.attestation).toMatchObject({ numeroReference: 'ATT-IT-2026-00001', documentId: 'doc-1' });
      expect(attestationService.demander).toHaveBeenCalledWith(
        prisma,
        expect.objectContaining({ inscriptionId: 'insc-1', coursNiveau: 'Débutant', participantNom: 'Bah' }),
        acteurId,
      );
      expect(prisma.inscriptionCoursSupportIT.update).toHaveBeenCalledWith({
        where: { id: 'insc-1' },
        data: { statut: StatutInscriptionCoursSupportIT.TERMINE },
      });
    });

    it('réussite sans registre → note enregistrée, attestation à demander plus tard', async () => {
      attestationService.registreDisponible.mockResolvedValue(false);
      const result = await service.evaluer('insc-1', { note: 16, statutReussite: true }, acteurId);
      expect(result.attestation).toBeUndefined();
      expect(result.statutReussite).toBe(true);
      expect(attestationService.demander).not.toHaveBeenCalled();
    });

    it('échec → pas d’attestation', async () => {
      prisma.evaluationSupportIT.create.mockResolvedValue({
        id: 'eval-2',
        inscriptionId: 'insc-1',
        note: 5,
        date: new Date(),
        statutReussite: false,
      });
      const result = await service.evaluer('insc-1', { note: 5, statutReussite: false }, acteurId);
      expect(result.attestation).toBeUndefined();
      expect(attestationService.demander).not.toHaveBeenCalled();
    });
  });

  describe('demanderAttestation', () => {
    const reussie = (statutReussite: boolean) => ({
      cours: { titre: 'Bureautique niveau 1', niveau: 'Débutant' },
      participant: { nom: 'Bah', prenom: 'Mamadou' },
      evaluation: { statutReussite, date: new Date('2026-12-29T10:00:00Z') },
    });

    it('inscription introuvable → 404 ; sans réussite → 409', async () => {
      prisma.inscriptionCoursSupportIT.findUnique.mockResolvedValue(null);
      await expect(service.demanderAttestation('missing', acteurId)).rejects.toBeInstanceOf(NotFoundException);
      prisma.inscriptionCoursSupportIT.findUnique.mockResolvedValue({ ...reussie(true), evaluation: null });
      await expect(service.demanderAttestation('insc-1', acteurId)).rejects.toBeInstanceOf(ConflictException);
      prisma.inscriptionCoursSupportIT.findUnique.mockResolvedValue(reussie(false));
      await expect(service.demanderAttestation('insc-1', acteurId)).rejects.toBeInstanceOf(ConflictException);
      expect(attestationService.demander).not.toHaveBeenCalled();
    });

    it('attestation en vigueur → renvoyée sans nouveau numéro, même sans registre', async () => {
      prisma.inscriptionCoursSupportIT.findUnique.mockResolvedValue(reussie(true));
      attestationService.registreDisponible.mockResolvedValue(false);
      attestationService.dernieres.mockResolvedValue(new Map([['insc-1', ATTESTATION]]));
      await expect(service.demanderAttestation('insc-1', acteurId)).resolves.toEqual(ATTESTATION);
      expect(attestationService.demander).not.toHaveBeenCalled();
    });

    it('registre absent → 409 qui nomme le registre', async () => {
      prisma.inscriptionCoursSupportIT.findUnique.mockResolvedValue(reussie(true));
      attestationService.registreDisponible.mockResolvedValue(false);
      await expect(service.demanderAttestation('insc-1', acteurId)).rejects.toThrow('ATTESTATIONS_SUPPORT_IT');
    });
  });
});
