import { Module } from '@nestjs/common';
import { OutboxModule } from '../outbox/outbox.module';
import { CopiesEmailService } from './copies-email/copies-email.service';
import { NotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';

/**
 * Module transverse — Notifications (REGLES_IMPLEMENTATION § 6.5).
 *
 * Mécanisme unique, réutilisé par tous les modules métier : un module qui
 * doit notifier importe `NotificationsModule` et appelle
 * `NotificationsService.notifier(tx, …)` dans sa propre transaction.
 * Une copie par e-mail peut être demandée au worker pour certaines catégories
 * (`NOTIFICATIONS_EMAIL_CATEGORIES`, aucune par défaut). Pas de SMS.
 */
@Module({
  imports: [OutboxModule],
  controllers: [NotificationsController],
  providers: [NotificationsService, CopiesEmailService],
  exports: [NotificationsService],
})
export class NotificationsModule {}
