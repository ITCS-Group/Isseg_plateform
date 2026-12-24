import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentsModule } from '../../documents/documents.module';
import { NotificationsModule } from '../../notifications/notifications.module';
import { StorageModule } from '../../storage/storage.module';
import { CONFIG_ENGAGEMENTS, type ConfigEngagements } from './engagements.config';
import { EngagementsController } from './engagements.controller';
import {
  ConstitutionEngagementGuard,
  DecisionEngagementGuard,
  LectureEngagementGuard,
} from './engagements.guards';
import { EngagementsService } from './engagements.service';

/** Engagement de dépense (chantier F-02). */
@Module({
  imports: [DocumentsModule, StorageModule, NotificationsModule],
  controllers: [EngagementsController],
  providers: [
    EngagementsService,
    ConstitutionEngagementGuard,
    DecisionEngagementGuard,
    LectureEngagementGuard,
    {
      provide: CONFIG_ENGAGEMENTS,
      inject: [ConfigService],
      useFactory: (config: ConfigService): ConfigEngagements =>
        config.getOrThrow<ConfigEngagements>('engagements'),
    },
  ],
  exports: [EngagementsService],
})
export class EngagementsModule {}
