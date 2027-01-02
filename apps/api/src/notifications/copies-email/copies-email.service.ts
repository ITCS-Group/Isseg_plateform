import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Prisma } from '@prisma/client';
import { OutboxService } from '../../outbox/outbox.service';
import type { NotifierInput } from '../notifications.types';
import type { ConfigCopiesEmail } from './copies-email.config';

/**
 * Copie par e-mail des notifications (`copies-email.config.ts`).
 *
 * L'e-mail ne reprend que le titre : le texte de la notification peut contenir
 * des données personnelles, il se lit dans le portail après connexion. Un
 * envoi par destinataire : personne ne voit l'adresse d'un autre.
 */
@Injectable()
export class CopiesEmailService {
  private readonly config: ConfigCopiesEmail;

  constructor(
    private readonly outbox: OutboxService,
    configService: ConfigService,
  ) {
    this.config = configService.getOrThrow<ConfigCopiesEmail>('copiesEmail');
  }

  /** Écrit les demandes d'envoi dans la transaction de la notification. */
  async demander(
    tx: Prisma.TransactionClient,
    input: NotifierInput,
    notifications: readonly { id: string; destinataireId: string }[],
  ): Promise<void> {
    if (!this.config.categories.has(input.categorie)) return;

    const comptes = await tx.utilisateur.findMany({
      where: { id: { in: notifications.map((n) => n.destinataireId) }, estActif: true },
      select: { id: true, email: true },
    });
    const adresses = new Map(comptes.map((compte) => [compte.id, compte.email]));
    const { sujet, texte } = this.rediger(input);

    await this.outbox.publierPlusieurs(
      tx,
      notifications.flatMap(({ id, destinataireId }) => {
        const email = adresses.get(destinataireId);
        return email
          ? [
              {
                eventType: 'EmailNotificationRequested' as const,
                aggregateId: id,
                payload: { destinataires: [email], sujet, texte },
              },
            ]
          : [];
      }),
    );
  }

  private rediger(input: NotifierInput): { sujet: string; texte: string } {
    const titre = input.titre.replace(/\s+/g, ' ').trim();
    const { urlPortail } = this.config;
    const acces = urlPortail
      ? `Pour la lire, connectez-vous au portail :\n${urlPortail}${input.lien ?? '/'}`
      : 'Pour la lire, connectez-vous au portail.';
    return {
      sujet: `ISSEG : ${titre}`,
      texte:
        `Bonjour,\n\nVous avez une nouvelle notification sur le portail de l'ISSEG :\n${titre}\n\n` +
        `${acces}\n\nMessage automatique, merci de ne pas y répondre.\n`,
    };
  }
}
