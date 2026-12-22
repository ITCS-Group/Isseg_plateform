import type { Prisma } from '@prisma/client';
import { OutboxService } from './outbox.service';

describe('OutboxService.publier', () => {
  it("écrit l'événement avec le client de la transaction de l'appelant", async () => {
    const tx = { outboxEvent: { create: jest.fn().mockResolvedValue({ id: 'evt-1' }) } };
    const service = new OutboxService();

    const resultat = await service.publier(tx as unknown as Prisma.TransactionClient, {
      eventType: 'EmailNotificationRequested',
      aggregateId: 'user-1',
      payload: { destinataires: ['a@isseg.local'], sujet: 'Objet', texte: 'Corps' },
    });

    expect(resultat).toEqual({ id: 'evt-1' });
    expect(tx.outboxEvent.create).toHaveBeenCalledWith({
      data: {
        aggregateId: 'user-1',
        eventType: 'EmailNotificationRequested',
        payload: { destinataires: ['a@isseg.local'], sujet: 'Objet', texte: 'Corps' },
      },
      select: { id: true },
    });
  });

  it("une erreur d'écriture remonte et annule la transaction métier", async () => {
    // Simulation d'un `$transaction` : la mutation métier et l'événement
    // partagent `tx` ; si l'écriture de l'événement échoue, la transaction
    // entière est rejetée et rien n'est validé.
    const validees: string[] = [];
    const tx = {
      etudiant: { update: jest.fn().mockResolvedValue({}) },
      outboxEvent: { create: jest.fn().mockRejectedValue(new Error('écriture impossible')) },
    };
    const $transaction = async <T>(fn: (client: typeof tx) => Promise<T>): Promise<T> => {
      const resultat = await fn(tx);
      validees.push('commit');
      return resultat;
    };
    const service = new OutboxService();

    await expect(
      $transaction(async (client) => {
        await client.etudiant.update();
        await service.publier(client as unknown as Prisma.TransactionClient, {
          eventType: 'EmailNotificationRequested',
          aggregateId: 'user-1',
          payload: { destinataires: ['a@isseg.local'], sujet: 'Objet', texte: 'Corps' },
        });
      }),
    ).rejects.toThrow('écriture impossible');
    expect(validees).toEqual([]);
  });
});
