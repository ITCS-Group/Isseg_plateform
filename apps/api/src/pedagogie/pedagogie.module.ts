import { Module } from '@nestjs/common';
import { CorrectionNotesModule } from './correction-notes/correction-notes.module';
import { CoursClasseModule } from './cours-classe/cours-classe.module';
import { CoursScenarisesModule } from './cours-scenarises/cours-scenarises.module';
import { EpreuveModule } from './epreuve/epreuve.module';
import { FeuilleNotesModule } from './feuille-notes/feuille-notes.module';
import { LotNotesModule } from './lot-notes/lot-notes.module';
import { NoteEtudiantModule } from './note-etudiant/note-etudiant.module';
import { ReclamationsNotesModule } from './reclamations-notes/reclamations-notes.module';
import { RelevesNotesModule } from './releves-notes/releves-notes.module';
import { ResultatsAnnuelsModule } from './resultats-annuels/resultats-annuels.module';

/**
 * Module barrel regroupant tous les sous-modules du domaine Pédagogie.
 * Importer uniquement PedagogieModule dans AppModule.
 */
@Module({
  imports: [
    CoursScenarisesModule,
    CoursClasseModule,
    EpreuveModule,
    NoteEtudiantModule,
    FeuilleNotesModule,
    LotNotesModule,
    ReclamationsNotesModule,
    CorrectionNotesModule,
    ResultatsAnnuelsModule,
    RelevesNotesModule,
  ],
  exports: [CoursClasseModule, EpreuveModule, NoteEtudiantModule, LotNotesModule, ResultatsAnnuelsModule],
})
export class PedagogieModule {}
