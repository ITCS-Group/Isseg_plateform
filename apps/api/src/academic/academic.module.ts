import { Module } from '@nestjs/common';
import { AnneeUniversitaireModule } from './annees-universitaires/annee-universitaire.module';
import { ClasseModule } from './classes/classe.module';
import { DepartementModule } from './departements/departement.module';
import { FiliereModule } from './filieres/filiere.module';
import { PerimetreModule } from './perimetre/perimetre.module';
import { SectionAcademiqueModule } from './sections/section-academique.module';

/**
 * Module barrel des référentiels académiques (P0-04) : départements,
 * sections (B-03), filières, classes et années universitaires, ainsi que le
 * périmètre de lecture par département ou section (B-03).
 * Importer uniquement AcademicModule dans AppModule.
 */
@Module({
  imports: [
    DepartementModule,
    SectionAcademiqueModule,
    FiliereModule,
    ClasseModule,
    AnneeUniversitaireModule,
    PerimetreModule,
  ],
  exports: [
    DepartementModule,
    SectionAcademiqueModule,
    FiliereModule,
    ClasseModule,
    AnneeUniversitaireModule,
    PerimetreModule,
  ],
})
export class AcademicModule {}
