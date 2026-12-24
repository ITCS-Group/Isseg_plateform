import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CircuitsModule } from '../../circuits/circuits.module';
import { MoodleSyncModule } from '../../lms-moodle/moodle-sync.module';
import { NotificationsModule } from '../../notifications/notifications.module';
import { CONFIG_ABANDON, type ConfigAbandon } from './abandon.config';
import { AbandonController } from './abandon.controller';
import { DemandeRepriseGuard, LectureAbandonGuard } from './abandon.guards';
import { AbandonService } from './abandon.service';

/**
 * Module du workflow Abandon (déclaration + reprise).
 *
 * Expose le service de transition et son contrôleur HTTP mince.
 * Les guards (JWT, Roles) et le ValidationPipe sont globaux (AppModule/main.ts).
 * PrismaService est fourni globalement par PrismaModule (@Global).
 * La demande de reprise circule dans le circuit `REPRISE_COURS` (C-04, S-07).
 */
@Module({
  // Synchronisation Moodle à l'abandon et à la reprise (B-10b) ; circuit de
  // la demande de reprise (C-04) ; notification de l'étudiant (S-07).
  imports: [MoodleSyncModule, CircuitsModule, NotificationsModule],
  controllers: [AbandonController],
  providers: [
    AbandonService,
    DemandeRepriseGuard,
    LectureAbandonGuard,
    {
      provide: CONFIG_ABANDON,
      inject: [ConfigService],
      useFactory: (config: ConfigService): ConfigAbandon => config.getOrThrow<ConfigAbandon>('abandon'),
    },
  ],
  exports: [AbandonService],
})
export class AbandonModule {}
