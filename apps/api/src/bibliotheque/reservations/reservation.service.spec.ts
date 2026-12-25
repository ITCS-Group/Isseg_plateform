import { ConflictException, NotFoundException } from '@nestjs/common';
import { Prisma, StatutReservation } from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import { ReservationService } from './reservation.service';

interface PrismaMock {
  ouvrage: { findUnique: jest.Mock };
  abonne: { findUnique: jest.Mock };
  reservation: { findFirst: jest.Mock; create: jest.Mock };
  auditLog: { create: jest.Mock };
  $queryRaw: jest.Mock;
  $transaction: jest.Mock;
}

describe('ReservationService', () => {
  let service: ReservationService;
  let prisma: PrismaMock;
  let audit: AuditService;

  beforeEach(() => {
    prisma = {
      ouvrage: {
        findUnique: jest.fn().mockResolvedValue({ id: 'ouv-1', titre: 'Livre', exemplairesDisponibles: 0 }),
      },
      abonne: { findUnique: jest.fn().mockResolvedValue({ id: 'ab-1' }) },
      reservation: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({
          id: 'res-1',
          ouvrageId: 'ouv-1',
          abonneId: 'ab-1',
          dateReservation: new Date(),
          statut: StatutReservation.EN_ATTENTE,
          createdAt: new Date(),
          updatedAt: new Date(),
          ouvrage: { titre: 'Livre' },
        }),
      },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
      $queryRaw: jest.fn().mockResolvedValue([]),
      $transaction: jest.fn((cb: (tx: unknown) => unknown) => cb(prisma)),
    };
    audit = new AuditService();
    jest.spyOn(audit, 'record');
    service = new ReservationService(prisma as never, audit);
  });

  it('ouvrage introuvable → NotFoundException', async () => {
    prisma.ouvrage.findUnique.mockResolvedValue(null);
    await expect(service.create({ ouvrageId: 'x' }, 'user-1')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('exemplaires disponibles → ConflictException (emprunter, pas réserver)', async () => {
    prisma.ouvrage.findUnique.mockResolvedValue({ id: 'ouv-1', titre: 'Livre', exemplairesDisponibles: 2 });
    await expect(service.create({ ouvrageId: 'ouv-1' }, 'user-1')).rejects.toBeInstanceOf(ConflictException);
  });

  it('aucun profil abonné → NotFoundException', async () => {
    prisma.abonne.findUnique.mockResolvedValue(null);
    await expect(service.create({ ouvrageId: 'ouv-1' }, 'user-1')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('réservation déjà en attente → ConflictException', async () => {
    prisma.reservation.findFirst.mockResolvedValue({ id: 'existing' });
    await expect(service.create({ ouvrageId: 'ouv-1' }, 'user-1')).rejects.toBeInstanceOf(ConflictException);
  });

  it('doublon arrêté par l’index unique (P2002) → ConflictException', async () => {
    prisma.reservation.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('doublon', { code: 'P2002', clientVersion: 'test' }),
    );
    await expect(service.create({ ouvrageId: 'ouv-1' }, 'user-1')).rejects.toBeInstanceOf(ConflictException);
  });

  it('création auditée dans la transaction, l’acteur étant l’abonné lui-même', async () => {
    await service.create({ ouvrageId: 'ouv-1' }, 'user-1');
    expect(audit.record).toHaveBeenCalledWith(prisma, {
      action: 'CREATE',
      entity: 'Reservation',
      entityId: 'res-1',
      actorId: 'user-1',
      details: { ouvrageId: 'ouv-1', abonneId: 'ab-1' },
    });
  });

  it('création réussie', async () => {
    const result = await service.create({ ouvrageId: 'ouv-1' }, 'user-1');
    expect(result.id).toBe('res-1');
    expect(prisma.reservation.create).toHaveBeenCalledWith({
      data: { ouvrageId: 'ouv-1', abonneId: 'ab-1' },
      select: expect.anything(),
    });
  });
});
