import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PerimetreModule } from '../../academic/perimetre/perimetre.module';
import { NotificationsModule } from '../notifications.module';
import { CONFIG_DIFFUSIONS, type ConfigDiffusions } from './diffusions.config';
import { DiffusionsController } from './diffusions.controller';
import { EmetteurDiffusionGuard } from './diffusions.guards';
import { DiffusionsService } from './diffusions.service';

/** Diffusions ciblées (chantier B-07). `DiffusionsService.diffuser` est exporté pour les modules métier. */
@Module({
  imports: [NotificationsModule, PerimetreModule],
  controllers: [DiffusionsController],
  providers: [
    DiffusionsService,
    EmetteurDiffusionGuard,
    {
      provide: CONFIG_DIFFUSIONS,
      inject: [ConfigService],
      useFactory: (config: ConfigService): ConfigDiffusions =>
        config.getOrThrow<ConfigDiffusions>('diffusions'),
    },
  ],
  exports: [DiffusionsService],
})
export class DiffusionsModule {}
