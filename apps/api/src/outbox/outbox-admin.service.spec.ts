import { ConflictException, NotFoundException } from '@nestjs/common';
import { OutboxEventStatus } from '@prisma/client';
import type { AuditService } from '../common/audit/audit.service';
import type { PrismaService } from '../database/prisma/prisma.service';
import { OutboxAdminService } from './outbox-admin.service';

function construire() {
  const tx = {
    outboxEvent: {
      findUnique: jest.fn(),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      findUniqueOrThrow: jest.fn().mockResolvedValue({
        id: 'evt-1',
        eventType: 'EmailNotificationRequested',
        status: OutboxEventStatus.PENDING,
      }),
    },
  };
  const prisma = {
    $transaction: jest.fn((fn: (client: typeof tx) => unknown) => fn(tx)),
    outboxEvent: { findMany: jest.fn().mockResolvedValue([]), count: jest.fn().mockResolvedValue(0) },
  };
  const audit = { record: jest.fn().mockResolvedValue(undefined) };
  const service = new OutboxAdminService(
    prisma as unknown as PrismaService,
    audit as unknown as AuditService,
  );
  return { service, prisma, tx, audit };
}

describe('OutboxAdminService.relancer', () => {
  it('remet un événement FAILED en PENDING et journalise un UPDATE dans la même transaction', async () => {
    const { service, tx, audit } = construire();
    tx.outboxEvent.findUnique.mockResolvedValue({
      status: OutboxEventStatus.FAILED,
      eventType: 'EmailNotificationRequested',
      attempts: 8,
    });

    const resultat = await service.relancer('evt-1', 'admin-1');

    expect(resultat).toMatchObject({ id: 'evt-1', status: OutboxEventStatus.PENDING });
    expect(tx.outboxEvent.updateMany).toHaveBeenCalledWith({
      where: { id: 'evt-1', status: OutboxEventStatus.FAILED },
      data: {
        status: OutboxEventStatus.PENDING,
        attempts: 0,
        availableAt: expect.any(Date),
        lockedAt: null,
      },
    });
    expect(audit.record).toHaveBeenCalledWith(tx, {
      action: 'UPDATE',
      entity: 'OutboxEvent',
      entityId: 'evt-1',
      actorId: 'admin-1',
      details: {
        eventType: 'EmailNotificationRequested',
        de: OutboxEventStatus.FAILED,
        vers: OutboxEventStatus.PENDING,
        tentativesPrecedentes: 8,
      },
    });
    // Le payload n'est jamais relu ni renvoyé.
    const select = tx.outboxEvent.findUniqueOrThrow.mock.calls[0][0].select;
    expect(select.payload).toBeUndefined();
  });

  it('404 si l’événement est introuvable', async () => {
    const { service, tx, audit } = construire();
    tx.outboxEvent.findUnique.mockResolvedValue(null);

    await expect(service.relancer('evt-x', 'admin-1')).rejects.toBeInstanceOf(NotFoundException);
    expect(tx.outboxEvent.updateMany).not.toHaveBeenCalled();
    expect(audit.record).not.toHaveBeenCalled();
  });

  it.each([OutboxEventStatus.PENDING, OutboxEventStatus.PROCESSING, OutboxEventStatus.PROCESSED])(
    '409 pour un événement %s',
    async (status) => {
      const { service, tx, audit } = construire();
      tx.outboxEvent.findUnique.mockResolvedValue({ status, eventType: 'X', attempts: 0 });

      await expect(service.relancer('evt-1', 'admin-1')).rejects.toBeInstanceOf(ConflictException);
      expect(tx.outboxEvent.updateMany).not.toHaveBeenCalled();
      expect(audit.record).not.toHaveBeenCalled();
    },
  );

  it('409 si une relance concurrente a déjà changé le statut', async () => {
    const { service, tx, audit } = construire();
    tx.outboxEvent.findUnique.mockResolvedValue({
      status: OutboxEventStatus.FAILED,
      eventType: 'X',
      attempts: 1,
    });
    tx.outboxEvent.updateMany.mockResolvedValue({ count: 0 });

    await expect(service.relancer('evt-1', 'admin-1')).rejects.toBeInstanceOf(ConflictException);
    expect(audit.record).not.toHaveBeenCalled();
  });
});

describe('OutboxAdminService.findAll', () => {
  it('filtre par statut et type, pagine, et ne sélectionne jamais le payload', async () => {
    const { service, prisma } = construire();
    prisma.outboxEvent.count.mockResolvedValue(45);

    const page = await service.findAll({
      page: 2,
      limit: 20,
      statut: OutboxEventStatus.FAILED,
      type: 'EmailNotificationRequested',
    });

    const arg = prisma.outboxEvent.findMany.mock.calls[0][0];
    expect(arg.where).toEqual({ status: OutboxEventStatus.FAILED, eventType: 'EmailNotificationRequested' });
    expect(arg.skip).toBe(20);
    expect(arg.take).toBe(20);
    expect(arg.select.payload).toBeUndefined();
    expect(arg.select.id).toBe(true);
    expect(page.meta).toEqual({ total: 45, page: 2, limit: 20, totalPages: 3 });
  });
});
