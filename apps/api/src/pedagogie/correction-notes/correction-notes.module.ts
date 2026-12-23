import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PerimetreModule } from '../../academic/perimetre/perimetre.module';
import { NotificationsModule } from '../../notifications/notifications.module';
import { LotNotesModule } from '../lot-notes/lot-notes.module';
import type { ConfigCorrectionNotes } from './correction-notes.config';
import { CorrectionNotesController } from './correction-notes.controller';
import {
  DemandeurCorrectionNotesGuard,
  DecideurCorrectionNotesGuard,
  LecteurCorrectionNotesGuard,
} from './correction-notes.guards';
import { CorrectionNotesService } from './correction-notes.service';
import {
  CONFIG_CORRECTION_NOTES,
  HabilitationsCorrectionNotesService,
} from './habilitations-correction-notes.service';

/**
 * Module CorrectionNotes (Pédagogie) : correction des notes après publication
 * (N-06). Lots, périmètre du dépôt et destinataires du dépôt viennent de
 * `LotNotesModule` ; PrismaService et AuditService sont fournis globalement.
 */
@Module({
  imports: [LotNotesModule, PerimetreModule, NotificationsModule],
  controllers: [CorrectionNotesController],
  providers: [
    {
      provide: CONFIG_CORRECTION_NOTES,
      inject: [ConfigService],
      useFactory: (configService: ConfigService) =>
        configService.getOrThrow<ConfigCorrectionNotes>('correctionNotes'),
    },
    HabilitationsCorrectionNotesService,
    DemandeurCorrectionNotesGuard,
    DecideurCorrectionNotesGuard,
    LecteurCorrectionNotesGuard,
    CorrectionNotesService,
  ],
})
export class CorrectionNotesModule {}
