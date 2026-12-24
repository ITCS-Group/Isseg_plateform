import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NotificationsModule } from '../../notifications/notifications.module';
import { CONFIG_SIGNALEMENTS, type ConfigSignalements } from './signalements.config';
import { SignalementsController } from './signalements.controller';
import { InstructionSignalementGuard, LectureSignalementGuard } from './signalements.guards';
import { SignalementsService } from './signalements.service';

/** Signalements d'état civil et de bourse (chantier S-09). */
@Module({
  imports: [NotificationsModule],
  controllers: [SignalementsController],
  providers: [
    SignalementsService,
    InstructionSignalementGuard,
    LectureSignalementGuard,
    {
      provide: CONFIG_SIGNALEMENTS,
      inject: [ConfigService],
      useFactory: (config: ConfigService): ConfigSignalements =>
        config.getOrThrow<ConfigSignalements>('signalements'),
    },
  ],
})
export class SignalementsModule {}
