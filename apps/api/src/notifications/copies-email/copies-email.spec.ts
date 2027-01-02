import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { CategorieNotification } from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import { PrismaService } from '../../database/prisma/prisma.service';
import { OutboxService } from '../../outbox/outbox.service';
import { NotificationsService } from '../notifications.service';
import { lireConfigCopiesEmail, listerAnomaliesConfigCopiesEmail } from './copies-email.config';
import { CopiesEmailService } from './copies-email.service';

describe('configuration des copies par e-mail', () => {
  it('aucune catégorie par défaut ; valeurs lues sans espaces ni barre finale', () => {
    expect(lireConfigCopiesEmail({})).toEqual({ categories: new Set() });
    expect(
      lireConfigCopiesEmail({
        NOTIFICATIONS_EMAIL_CATEGORIES: 'SYSTEME, ANNONCE',
        NOTIFICATIONS_EMAIL_URL_PORTAIL: 'https://portail.example/',
      }),
    ).toEqual({ categories: new Set(['SYSTEME', 'ANNONCE']), urlPortail: 'https://portail.example' });
  });

  it('refuse une catégorie inconnue et une adresse invalide, sans citer la valeur', () => {
    const anomalies = listerAnomaliesConfigCopiesEmail({
      NOTIFICATIONS_EMAIL_CATEGORIES: 'SYSTEME,MESSAGES',
      NOTIFICATIONS_EMAIL_URL_PORTAIL: 'https://moi:secret@portail.example',
    });
    expect(anomalies).toHaveLength(2);
    expect(anomalies.join()).not.toMatch(/MESSAGES|secret/);
    expect(listerAnomaliesConfigCopiesEmail({ NOTIFICATIONS_EMAIL_CATEGORIES: '' })).toEqual([]);
  });
});

describe('copie par e-mail d’une notification', () => {
  async function construire(env: Record<string, string>) {
    const tx = {
      notification: { createMany: jest.fn() },
      auditLog: { createMany: jest.fn() },
      // Le compte « inactif » est écarté par la requête.
      utilisateur: { findMany: jest.fn().mockResolvedValue([{ id: 'u-1', email: 'a@isseg.example' }]) },
      outboxEvent: { createMany: jest.fn() },
    };
    const module = await Test.createTestingModule({
      providers: [
        NotificationsService,
        CopiesEmailService,
        OutboxService,
        AuditService,
        { provide: PrismaService, useValue: {} },
        { provide: ConfigService, useValue: { getOrThrow: () => lireConfigCopiesEmail(env) } },
      ],
    }).compile();
    const ids = await module.get(NotificationsService).notifier(
      tx as never,
      {
        destinataireIds: ['u-1', 'inactif'],
        categorie: CategorieNotification.SYSTEME,
        titre: 'Nouveau\nmessage',
        message: 'Contenu personnel',
        lien: '/messages/1',
      },
      null,
    );
    return { tx, ids };
  }

  it('catégorie choisie : un envoi par compte actif, titre et lien seulement', async () => {
    const { tx, ids } = await construire({
      NOTIFICATIONS_EMAIL_CATEGORIES: 'SYSTEME',
      NOTIFICATIONS_EMAIL_URL_PORTAIL: 'https://portail.example',
    });

    expect(tx.utilisateur.findMany.mock.calls[0][0].where).toEqual({
      id: { in: ['u-1', 'inactif'] },
      estActif: true,
    });
    const { data } = tx.outboxEvent.createMany.mock.calls[0][0];
    expect(data).toEqual([
      {
        aggregateId: ids[0],
        eventType: 'EmailNotificationRequested',
        payload: {
          destinataires: ['a@isseg.example'],
          sujet: 'ISSEG : Nouveau message',
          texte: expect.stringContaining('https://portail.example/messages/1'),
        },
      },
    ]);
    expect(data[0].payload.texte).not.toContain('Contenu personnel');
  });

  it('autre catégorie, ou aucune : rien de demandé', async () => {
    for (const env of [{}, { NOTIFICATIONS_EMAIL_CATEGORIES: 'ANNONCE' }]) {
      const { tx } = await construire(env as Record<string, string>);
      expect(tx.notification.createMany).toHaveBeenCalled();
      expect(tx.utilisateur.findMany).not.toHaveBeenCalled();
      expect(tx.outboxEvent.createMany).not.toHaveBeenCalled();
    }
  });
});
