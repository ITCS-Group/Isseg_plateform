import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NotificationsModule } from '../notifications/notifications.module';
import { CONFIG_CIRCUITS, type ConfigCircuits } from './circuits.config';
import { CircuitsController } from './circuits.controller';
import { SuiviCircuitsGuard } from './circuits.guards';
import { CircuitsService } from './circuits.service';

/**
 * Circuits paramétrables (chantier C-04). `CircuitsService` est exporté :
 * un module métier lance ses instances (`demarrer`) et reçoit leur issue
 * (`enregistrerIssue`).
 */
@Module({
  imports: [NotificationsModule],
  controllers: [CircuitsController],
  providers: [
    CircuitsService,
    SuiviCircuitsGuard,
    {
      provide: CONFIG_CIRCUITS,
      inject: [ConfigService],
      useFactory: (config: ConfigService): ConfigCircuits => config.getOrThrow<ConfigCircuits>('circuits'),
    },
  ],
  exports: [CircuitsService],
})
export class CircuitsModule {}
