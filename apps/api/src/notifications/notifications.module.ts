import { Module } from '@nestjs/common';
import { NotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';

/**
 * Module transverse — Notifications (REGLES_IMPLEMENTATION § 6.5).
 *
 * Mécanisme unique, réutilisé par tous les modules métier : un module qui
 * doit notifier importe `NotificationsModule` et appelle
 * `NotificationsService.notifier(tx, …)` dans sa propre transaction.
 * L'envoi par e-mail ou SMS (via le worker) n'est pas géré ici.
 */
@Module({
  controllers: [NotificationsController],
  providers: [NotificationsService],
  exports: [NotificationsService],
})
export class NotificationsModule {}
