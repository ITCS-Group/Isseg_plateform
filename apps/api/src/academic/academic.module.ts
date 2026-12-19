import { Module } from '@nestjs/common';
import { AnneeUniversitaireModule } from './annees-universitaires/annee-universitaire.module';
import { ClasseModule } from './classes/classe.module';
import { DepartementModule } from './departements/departement.module';
import { FiliereModule } from './filieres/filiere.module';

/**
 * Module barrel des référentiels académiques (P0-04) : départements,
 * filières, classes et années universitaires.
 * Importer uniquement AcademicModule dans AppModule.
 */
@Module({
  imports: [DepartementModule, FiliereModule, ClasseModule, AnneeUniversitaireModule],
  exports: [DepartementModule, FiliereModule, ClasseModule, AnneeUniversitaireModule],
})
export class AcademicModule {}
