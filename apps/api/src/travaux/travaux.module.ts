import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NotificationsModule } from '../notifications/notifications.module';
import { StorageModule } from '../storage/storage.module';
import { CONFIG_TRAVAUX, type ConfigTravaux } from './travaux.config';
import { TravauxController } from './travaux.controller';
import { TraitementTravauxGuard, ValidationTravauxGuard } from './travaux.guards';
import { TravauxService } from './travaux.service';

/** Demandes de travaux — maintenance des bâtiments (chantier MB-01). */
@Module({
  imports: [NotificationsModule, StorageModule],
  controllers: [TravauxController],
  providers: [
    TravauxService,
    TraitementTravauxGuard,
    ValidationTravauxGuard,
    {
      provide: CONFIG_TRAVAUX,
      inject: [ConfigService],
      useFactory: (config: ConfigService): ConfigTravaux => config.getOrThrow<ConfigTravaux>('travaux'),
    },
  ],
})
export class TravauxModule {}
