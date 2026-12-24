import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NotificationsModule } from '../notifications/notifications.module';
import { CONFIG_ENERGIE, type ConfigEnergie } from './energie.config';
import { CoupuresCourantController, GroupesElectrogenesController } from './energie.controller';
import { GestionEnergieGuard, LectureEnergieGuard, SaisieEnergieGuard } from './energie.guards';
import { EnergieService } from './energie.service';

/** Énergie : groupes électrogènes, relevés de carburant, coupures (chantier MB-02). */
@Module({
  imports: [NotificationsModule],
  controllers: [GroupesElectrogenesController, CoupuresCourantController],
  providers: [
    EnergieService,
    LectureEnergieGuard,
    SaisieEnergieGuard,
    GestionEnergieGuard,
    {
      provide: CONFIG_ENERGIE,
      inject: [ConfigService],
      useFactory: (config: ConfigService): ConfigEnergie => config.getOrThrow<ConfigEnergie>('energie'),
    },
  ],
})
export class EnergieModule {}
