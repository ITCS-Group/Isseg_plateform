import { Module } from '@nestjs/common';
import { PerimetreModule } from '../../academic/perimetre/perimetre.module';
import { NoteEtudiantController } from './note-etudiant.controller';
import { NoteEtudiantService } from './note-etudiant.service';

/**
 * Module NoteEtudiant (Pédagogie).
 *
 * PrismaService est fourni globalement par PrismaModule (@Global).
 */
@Module({
  // Filtre de périmètre des lectures (B-03).
  imports: [PerimetreModule],
  controllers: [NoteEtudiantController],
  providers: [NoteEtudiantService],
  exports: [NoteEtudiantService],
})
export class NoteEtudiantModule {}
