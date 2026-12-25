import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentsModule } from '../../documents/documents.module';
import { RegularityModule } from '../../scolarite/regularity/regularity.module';
import type { ConfigReclamationsNotes } from '../reclamations-notes/reclamations-notes.config';
import { ResultatsAnnuelsModule } from '../resultats-annuels/resultats-annuels.module';
import { RelevesNotesController } from './releves-notes.controller';
import { CONFIG_RELEVES_RECLAMATIONS, RelevesNotesService } from './releves-notes.service';

/**
 * Module RelevesNotes (Pédagogie, chantier N-08) : relevés de notes annuels,
 * à partir des résultats calculés (N-07), numérotés et générés en PDF par le
 * socle des documents (B-06). PrismaService et AuditService sont fournis
 * globalement.
 */
@Module({
  imports: [ResultatsAnnuelsModule, RegularityModule, DocumentsModule],
  controllers: [RelevesNotesController],
  providers: [
    {
      provide: CONFIG_RELEVES_RECLAMATIONS,
      inject: [ConfigService],
      useFactory: (configService: ConfigService) =>
        configService.getOrThrow<ConfigReclamationsNotes>('reclamationsNotes'),
    },
    RelevesNotesService,
  ],
  // Exporté pour les demandes de relevé des documents officiels (S-05).
  exports: [RelevesNotesService],
})
export class RelevesNotesModule {}
