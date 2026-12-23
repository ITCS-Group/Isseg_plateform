import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PerimetreModule } from '../../academic/perimetre/perimetre.module';
import { NotificationsModule } from '../../notifications/notifications.module';
import type { ConfigCircuitNotes } from './circuit-notes.config';
import { DecideurCircuitNotesGuard } from './decideur-circuit-notes.guard';
import { CONFIG_CIRCUIT_NOTES, DecideursCircuitNotesService } from './decideurs-circuit-notes.service';
import { LotNotesController } from './lot-notes.controller';
import { LotNotesService } from './lot-notes.service';
import { TransitionsLotNotesService } from './transitions-lot-notes.service';

/**
 * Module LotNotes (Pédagogie) : circuit de validation des notes — modèle et
 * lecture (N-01), décisions (N-03).
 *
 * PrismaService et AuditService sont fournis globalement.
 */
@Module({
  // Périmètre des lectures et des décideurs (B-03) ; notification du niveau suivant.
  imports: [PerimetreModule, NotificationsModule],
  controllers: [LotNotesController],
  providers: [
    {
      provide: CONFIG_CIRCUIT_NOTES,
      inject: [ConfigService],
      useFactory: (configService: ConfigService) =>
        configService.getOrThrow<ConfigCircuitNotes>('circuitNotes'),
    },
    DecideursCircuitNotesService,
    DecideurCircuitNotesGuard,
    LotNotesService,
    TransitionsLotNotesService,
  ],
  exports: [LotNotesService],
})
export class LotNotesModule {}
