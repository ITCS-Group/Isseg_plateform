import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { NatureRequete, StatutRequete, SousServiceIT } from '@prisma/client';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { AuditService } from '../../common/audit/audit.service';
import { InterventionService } from './intervention.service';

interface PrismaMock {
  requete: { findUnique: jest.Mock; findUniqueOrThrow: jest.Mock; updateMany: jest.Mock };
  technicien: { findFirst: jest.Mock };
  personnel: { findUnique: jest.Mock };
  intervention: { create: jest.Mock; findMany: jest.Mock; count: jest.Mock };
  $transaction: jest.Mock;
  auditLog: { create: jest.Mock };
}

const PAGE_1 = { page: 1, limit: 20 };

const REQUETE = {
  id: 'req-1',
  demandeurId: 'pers-1',
  sousServiceCible: SousServiceIT.MAINTENANCE,
  statut: StatutRequete.OUVERTE,
  nature: NatureRequete.RESEAU,
  demandeur: { utilisateur: { id: 'user-dem', estActif: true } },
};

const TECHNICIEN = { id: 'tech-1', sousService: SousServiceIT.MAINTENANCE };

const INTERVENTION_ROW = {
  id: 'int-1',
  requeteId: 'req-1',
  technicienId: 'tech-1',
  date: new Date(),
  compteRendu: 'Remplacement écran',
  createdAt: new Date(),
  updatedAt: new Date(),
  technicien: { personnel: { utilisateur: { nom: 'Camara', prenom: 'Ibrahim' } } },
};

function makeUser(overrides: Partial<AuthenticatedUser> = {}): AuthenticatedUser {
  return {
    id: 'user-1',
    email: 'u@isseg.local',
    nom: 'Test',
    prenom: 'User',
    estActif: true,
    roles: ['TECHNICIEN'],
    permissions: [],
    ...overrides,
  };
}

describe('InterventionService', () => {
  let service: InterventionService;
  let audit: AuditService;
  let prisma: PrismaMock;
  let notifier: jest.Mock;

  beforeEach(() => {
    prisma = {
      requete: {
        findUnique: jest.fn().mockResolvedValue(REQUETE),
        findUniqueOrThrow: jest.fn().mockResolvedValue({ statut: StatutRequete.EN_COURS }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      technicien: { findFirst: jest.fn().mockResolvedValue(TECHNICIEN) },
      personnel: { findUnique: jest.fn().mockResolvedValue(null) },
      intervention: {
        create: jest.fn().mockResolvedValue(INTERVENTION_ROW),
        findMany: jest.fn().mockResolvedValue([INTERVENTION_ROW]),
        count: jest.fn().mockResolvedValue(1),
      },
      $transaction: jest.fn((cb: (tx: unknown) => unknown) => cb(prisma)),
      auditLog: { create: jest.fn().mockResolvedValue({}) },
    };
    audit = new AuditService();
    jest.spyOn(audit, 'record');
    notifier = jest.fn().mockResolvedValue([]);
    service = new InterventionService(prisma as never, audit, { notifier } as never);
  });

  describe('create', () => {
    it('requête introuvable → NotFoundException', async () => {
      prisma.requete.findUnique.mockResolvedValue(null);
      await expect(service.create('req-1', { compteRendu: 'x'.repeat(10) }, 'user-1')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('requête clôturée → ConflictException', async () => {
      prisma.requete.findUnique.mockResolvedValue({ ...REQUETE, statut: StatutRequete.CLOTUREE });
      await expect(service.create('req-1', { compteRendu: 'x'.repeat(10) }, 'user-1')).rejects.toBeInstanceOf(
        ConflictException,
      );
    });

    it('aucun profil Technicien → ForbiddenException', async () => {
      prisma.technicien.findFirst.mockResolvedValue(null);
      await expect(service.create('req-1', { compteRendu: 'x'.repeat(10) }, 'user-1')).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    });

    it('technicien d’un autre sous-service → ForbiddenException', async () => {
      prisma.technicien.findFirst.mockResolvedValue({ id: 'tech-2', sousService: SousServiceIT.CYBER });
      await expect(service.create('req-1', { compteRendu: 'x'.repeat(10) }, 'user-1')).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    });

    it('requête OUVERTE → intervention créée + statut passé à EN_COURS', async () => {
      const result = await service.create('req-1', { compteRendu: 'Remplacement écran' }, 'user-1');
      expect(result.id).toBe('int-1');
      expect(prisma.requete.updateMany).toHaveBeenCalledWith({
        where: { id: 'req-1', statut: StatutRequete.OUVERTE },
        data: {
          statut: StatutRequete.EN_COURS,
          priseEnChargeParId: 'user-1',
          priseEnChargeLe: expect.any(Date),
          technicienId: expect.any(String),
        },
      });
      expect(notifier).toHaveBeenCalledTimes(1);
      expect(notifier).toHaveBeenCalledWith(
        prisma,
        expect.objectContaining({
          destinataireIds: ['user-dem'],
          titre: 'Requête informatique prise en charge',
          message: 'Votre requête « internet ou réseau » est prise en charge par le service informatique.',
          lien: '/assistance/req-1',
        }),
        'user-1',
      );
    });

    it('requête déjà EN_COURS → intervention créée, demandeur non prévenu à nouveau', async () => {
      prisma.requete.findUnique.mockResolvedValue({ ...REQUETE, statut: StatutRequete.EN_COURS });
      prisma.requete.updateMany.mockResolvedValue({ count: 0 });
      await service.create('req-1', { compteRendu: 'Suivi' }, 'user-1');
      expect(prisma.intervention.create).toHaveBeenCalledTimes(1);
      expect(notifier).not.toHaveBeenCalled();
    });

    it('requête clôturée entre la lecture et l’écriture → ConflictException, rien de créé', async () => {
      prisma.requete.updateMany.mockResolvedValue({ count: 0 });
      prisma.requete.findUniqueOrThrow.mockResolvedValue({ statut: StatutRequete.CLOTUREE });
      await expect(service.create('req-1', { compteRendu: 'Suivi' }, 'user-1')).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(prisma.intervention.create).not.toHaveBeenCalled();
      expect(notifier).not.toHaveBeenCalled();
    });
  });

  describe('findAllForRequete', () => {
    it('requête introuvable → NotFoundException', async () => {
      prisma.requete.findUnique.mockResolvedValue(null);
      await expect(service.findAllForRequete('req-1', PAGE_1, makeUser())).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('appelant hors périmètre → ForbiddenException', async () => {
      prisma.technicien.findFirst.mockResolvedValue({ id: 'tech-2', sousService: SousServiceIT.CYBER });
      await expect(
        service.findAllForRequete('req-1', PAGE_1, makeUser({ roles: ['TECHNICIEN'] })),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('technicien du bon sous-service → liste paginée retournée', async () => {
      const result = await service.findAllForRequete('req-1', PAGE_1, makeUser());
      expect(result.data).toHaveLength(1);
      expect(result.data[0].id).toBe('int-1');
      expect(result.meta).toEqual({ total: 1, page: 1, limit: 20, totalPages: 1 });
    });
  });
});
