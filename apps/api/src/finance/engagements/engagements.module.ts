import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentsModule } from '../../documents/documents.module';
import { NotificationsModule } from '../../notifications/notifications.module';
import { StorageModule } from '../../storage/storage.module';
import {
  GestionTypesDepenseGuard,
  LectureTypesDepenseGuard,
  TypesDepenseController,
} from '../types-depense/types-depense.controller';
import { TypesDepenseService } from '../types-depense/types-depense.service';
import { CONFIG_ENGAGEMENTS, type ConfigEngagements } from './engagements.config';
import { EngagementsController } from './engagements.controller';
import {
  ConstitutionEngagementGuard,
  DecisionEngagementGuard,
  LectureEngagementGuard,
} from './engagements.guards';
import { EngagementsService } from './engagements.service';

/**
 * Engagement de dépense (chantier F-02) et référentiel des types de dépense et
 * des pièces exigées (chantier F-03), qui partagent la configuration.
 */
@Module({
  imports: [DocumentsModule, StorageModule, NotificationsModule],
  controllers: [EngagementsController, TypesDepenseController],
  providers: [
    EngagementsService,
    TypesDepenseService,
    GestionTypesDepenseGuard,
    LectureTypesDepenseGuard,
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
