import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PerimetreModule } from '../academic/perimetre/perimetre.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { CreneauxService } from './creneaux.service';
import { CONFIG_EMPLOI_DU_TEMPS, type ConfigEmploiDuTemps } from './emploi-du-temps.config';
import { EmploiDuTempsController } from './emploi-du-temps.controller';
import { LectureEmploiDuTempsGuard, SaisieEmploiDuTempsGuard, SemestresGuard } from './emploi-du-temps.guards';
import { HabilitationsEmploiDuTempsService } from './habilitations.service';
import { SeancesService } from './seances.service';
import { SemestresService } from './semestres.service';

/** Emploi du temps (première version) : semestres, semaine type, séances. */
@Module({
  imports: [NotificationsModule, PerimetreModule],
  controllers: [EmploiDuTempsController],
  providers: [
    SemestresService,
    CreneauxService,
    SeancesService,
    HabilitationsEmploiDuTempsService,
    LectureEmploiDuTempsGuard,
    SaisieEmploiDuTempsGuard,
    SemestresGuard,
    {
      provide: CONFIG_EMPLOI_DU_TEMPS,
      inject: [ConfigService],
      useFactory: (config: ConfigService): ConfigEmploiDuTemps =>
        config.getOrThrow<ConfigEmploiDuTemps>('emploiDuTemps'),
    },
  ],
})
export class EmploiDuTempsModule {}
