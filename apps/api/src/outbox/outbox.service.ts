import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { PayloadsEvenementsOutbox, TypeEvenementOutbox } from './outbox.evenements';

/** Un événement à écrire dans l'outbox. */
export interface EvenementOutbox<T extends TypeEvenementOutbox> {
  eventType: T;
  /** Identifiant de l'objet métier concerné (dossier, cours, utilisateur…). */
  aggregateId: string;
  payload: PayloadsEvenementsOutbox[T];
}

/**
 * Écriture des événements d'outbox (chantier B-05a).
 *
 * Le client Prisma est un paramètre OBLIGATOIRE, et c'est le `tx` de la
 * transaction métier de l'appelant — même principe que `AuditService.record`.
 * L'événement est ainsi validé ou annulé avec la mutation qui le provoque :
 * jamais d'e-mail ni de synchronisation pour une opération annulée, jamais
 * d'opération validée sans son événement. L'envoi effectif est fait plus
 * tard, de façon asynchrone, par le relais (`OutboxRelaisService`).
 *
 * Volontairement pas de surcharge acceptant `PrismaService` : écrire un
 * événement hors transaction serait une erreur invisible à la relecture.
 */
@Injectable()
export class OutboxService {
  async publier<T extends TypeEvenementOutbox>(
    tx: Prisma.TransactionClient,
    evenement: EvenementOutbox<T>,
  ): Promise<{ id: string }> {
    return tx.outboxEvent.create({
      data: {
        aggregateId: evenement.aggregateId,
        eventType: evenement.eventType,
        payload: evenement.payload as unknown as Prisma.InputJsonValue,
      },
      select: { id: true },
    });
  }

  /** Plusieurs événements en une seule requête, pour un envoi à de nombreux destinataires. */
  async publierPlusieurs<T extends TypeEvenementOutbox>(
    tx: Prisma.TransactionClient,
    evenements: readonly EvenementOutbox<T>[],
  ): Promise<void> {
    if (evenements.length === 0) return;
    await tx.outboxEvent.createMany({
      data: evenements.map(({ aggregateId, eventType, payload }) => ({
        aggregateId,
        eventType,
        payload: payload as unknown as Prisma.InputJsonValue,
      })),
    });
  }
}
