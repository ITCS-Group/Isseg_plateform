import { Logger } from '@nestjs/common';
import { OutboxEventStatus } from '@prisma/client';
import { registreOutboxParDefaut } from './outbox.evenements';
import { SuiviEnvoisService } from './suivi-envois.service';

function construire(status: OutboxEventStatus | null) {
  const prisma = {
    outboxEvent: { findFirst: jest.fn().mockResolvedValue(status && { id: 'evt-1', status }) },
  };
  const publicateur = { avancement: jest.fn() };
  const service = new SuiviEnvoisService(prisma as never, registreOutboxParDefaut, publicateur as never);
  return { service, prisma, publicateur };
}

describe('SuiviEnvoisService', () => {
  it('lit le dernier envoi, dans l’ordre d’écriture', async () => {
    const { service, prisma } = construire(null);
    await expect(service.dernierEtat('cc-1', 'MOODLE_COURS_SYNC')).resolves.toBeNull();
    expect(prisma.outboxEvent.findFirst).toHaveBeenCalledWith({
      where: { aggregateId: 'cc-1', eventType: 'MOODLE_COURS_SYNC', payload: undefined },
      orderBy: { ordre: 'desc' },
      select: { id: true, status: true },
    });
  });

  it.each([
    [OutboxEventStatus.PENDING, 'EN_COURS'],
    [OutboxEventStatus.PROCESSING, 'EN_COURS'],
    [OutboxEventStatus.FAILED, 'ECHEC'],
  ])('%s → %s, sans interroger la file', async (status, attendu) => {
    const { service, publicateur } = construire(status);
    await expect(service.dernierEtat('cc-1', 'MOODLE_COURS_SYNC')).resolves.toBe(attendu);
    expect(publicateur.avancement).not.toHaveBeenCalled();
  });

  it.each([
    ['TERMINE', 'REUSSI'],
    ['INTROUVABLE', 'REUSSI'],
    ['EN_COURS', 'EN_COURS'],
    ['ECHEC', 'ECHEC'],
  ])('remis à la file, job %s → %s', async (avancement, attendu) => {
    const { service, publicateur } = construire(OutboxEventStatus.PROCESSED);
    publicateur.avancement.mockResolvedValue(avancement);
    await expect(service.dernierEtat('cc-1', 'MOODLE_COURS_SYNC')).resolves.toBe(attendu);
    expect(publicateur.avancement).toHaveBeenCalledWith('moodle-sync', 'evt-1');
  });

  it('file injoignable → INDETERMINE, jamais une réussite supposée', async () => {
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    const { service, publicateur } = construire(OutboxEventStatus.PROCESSED);
    publicateur.avancement.mockRejectedValue(new Error('ECONNREFUSED'));
    await expect(service.dernierEtat('cc-1', 'MOODLE_COURS_SYNC')).resolves.toBe('INDETERMINE');
  });
});
