import { Module } from '@nestjs/common';
import { PerimetreModule } from '../../academic/perimetre/perimetre.module';
import { LotNotesController } from './lot-notes.controller';
import { LotNotesService } from './lot-notes.service';

/**
 * Module LotNotes (Pédagogie) : modèle du circuit de validation des notes
 * (N-01), sans transitions.
 *
 * PrismaService et AuditService sont fournis globalement.
 */
@Module({
  // Filtre de périmètre des lectures (B-03).
  imports: [PerimetreModule],
  controllers: [LotNotesController],
  providers: [LotNotesService],
  exports: [LotNotesService],
})
export class LotNotesModule {}
