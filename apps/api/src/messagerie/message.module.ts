import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NotificationsModule } from '../notifications/notifications.module';
import { StorageModule } from '../storage/storage.module';
import { MessageController } from './message.controller';
import { MessageService } from './message.service';
import { CONFIG_MESSAGERIE, type ConfigMessagerie } from './messagerie.config';

/**
 * Module transverse — Messagerie interne. Remplace l'ancien modèle
 * Message (Parent), mort et jamais branché (voir schema.prisma). Ne vit
 * pas sous support-it/ : sert Support IT et tout usage futur (Portail
 * Parent inclus).
 */
@Module({
  imports: [NotificationsModule, StorageModule],
  controllers: [MessageController],
  providers: [
    MessageService,
    {
      provide: CONFIG_MESSAGERIE,
      inject: [ConfigService],
      useFactory: (config: ConfigService): ConfigMessagerie =>
        config.getOrThrow<ConfigMessagerie>('messagerie'),
    },
  ],
  exports: [MessageService],
})
export class MessageModule {}
