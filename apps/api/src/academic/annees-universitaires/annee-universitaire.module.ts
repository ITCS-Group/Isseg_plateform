import { Module } from '@nestjs/common';
import { AnneeUniversitaireController } from './annee-universitaire.controller';
import { AnneeUniversitaireService } from './annee-universitaire.service';

@Module({
  controllers: [AnneeUniversitaireController],
  providers: [AnneeUniversitaireService],
  exports: [AnneeUniversitaireService],
})
export class AnneeUniversitaireModule {}
