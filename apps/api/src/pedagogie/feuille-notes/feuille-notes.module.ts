import { Module } from '@nestjs/common';
import { FeuilleNotesController } from './feuille-notes.controller';
import { FeuilleNotesService } from './feuille-notes.service';

/** Lectures de l'enseignant titulaire pour saisir ses notes et constituer son lot. */
@Module({
  controllers: [FeuilleNotesController],
  providers: [FeuilleNotesService],
})
export class FeuilleNotesModule {}
