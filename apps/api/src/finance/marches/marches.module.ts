import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NotificationsModule } from '../../notifications/notifications.module';
import { CONFIG_MARCHES, type ConfigMarches } from './marches.config';
import { MarchesController, PlansPassationController } from './marches.controller';
import { GestionMarchesGuard, LectureMarchesGuard } from './marches.guards';
import { MarchesService } from './marches.service';

/** Plans de passation et marchés publics (chantier F-06). */
@Module({
  imports: [NotificationsModule],
  controllers: [PlansPassationController, MarchesController],
  providers: [
    MarchesService,
    GestionMarchesGuard,
    LectureMarchesGuard,
    {
      provide: CONFIG_MARCHES,
      inject: [ConfigService],
      useFactory: (config: ConfigService): ConfigMarches => config.getOrThrow<ConfigMarches>('marches'),
    },
  ],
  exports: [MarchesService],
})
export class MarchesModule {}
