import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NotificationsModule } from '../../notifications/notifications.module';
import { LotNotesModule } from '../lot-notes/lot-notes.module';
import { InstructionReclamationsGuard } from './instruction-reclamations.guard';
import type { ConfigReclamationsNotes } from './reclamations-notes.config';
import { ReclamationsNotesController } from './reclamations-notes.controller';
import { CONFIG_RECLAMATIONS_NOTES, ReclamationsNotesService } from './reclamations-notes.service';

/**
 * Module des réclamations sur les notes publiées (N-05). S'appuie sur les
 * lots de notes (périmètre de lecture, décideurs de l'étape SECTION) et sur
 * les notifications. PrismaService et AuditService sont fournis globalement.
 */
@Module({
  imports: [LotNotesModule, NotificationsModule],
  controllers: [ReclamationsNotesController],
  providers: [
    {
      provide: CONFIG_RECLAMATIONS_NOTES,
      inject: [ConfigService],
      useFactory: (configService: ConfigService) =>
        configService.getOrThrow<ConfigReclamationsNotes>('reclamationsNotes'),
    },
    ReclamationsNotesService,
    InstructionReclamationsGuard,
  ],
})
export class ReclamationsNotesModule {}
