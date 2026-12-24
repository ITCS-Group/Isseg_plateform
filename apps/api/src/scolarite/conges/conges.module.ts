import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CircuitsModule } from '../../circuits/circuits.module';
import { NotificationsModule } from '../../notifications/notifications.module';
import { StorageModule } from '../../storage/storage.module';
import { CONFIG_CONGES, type ConfigConges } from './conges.config';
import { CongesController } from './conges.controller';
import { LectureCongeGuard, SaisieCongeGuard } from './conges.guards';
import { CongesService } from './conges.service';

/** Congés académiques (chantier S-06), instruits par le circuit CONGE_ACADEMIQUE (C-04). */
@Module({
  imports: [StorageModule, NotificationsModule, CircuitsModule],
  controllers: [CongesController],
  providers: [
    CongesService,
    SaisieCongeGuard,
    LectureCongeGuard,
    {
      provide: CONFIG_CONGES,
      inject: [ConfigService],
      useFactory: (config: ConfigService): ConfigConges => config.getOrThrow<ConfigConges>('conges'),
    },
  ],
})
export class CongesModule {}
