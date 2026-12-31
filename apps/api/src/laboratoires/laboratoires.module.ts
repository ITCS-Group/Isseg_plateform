import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NotificationsModule } from '../notifications/notifications.module';
import { AccesService, GestionLaboratoiresGuard } from './acces.service';
import { CONFIG_LABORATOIRES, type ConfigLaboratoires } from './laboratoires.config';
import { LaboratoiresController } from './laboratoires.controller';
import { LaboratoiresService } from './laboratoires.service';
import { SeancesTpService } from './seances-tp.service';
import { StocksService } from './stocks.service';

/** Laboratoires : matériel, consommables, séances de travaux pratiques, bilan. */
@Module({
  imports: [NotificationsModule],
  controllers: [LaboratoiresController],
  providers: [
    AccesService,
    GestionLaboratoiresGuard,
    LaboratoiresService,
    StocksService,
    SeancesTpService,
    {
      provide: CONFIG_LABORATOIRES,
      inject: [ConfigService],
      useFactory: (config: ConfigService): ConfigLaboratoires =>
        config.getOrThrow<ConfigLaboratoires>('laboratoires'),
    },
  ],
})
export class LaboratoiresModule {}
