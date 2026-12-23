import { Module } from '@nestjs/common';
import { PreuvesPaiementController } from './preuves-paiement.controller';
import { PreuvesPaiementService } from './preuves-paiement.service';

/** Preuves de paiement Parcoursup des dossiers d'inscription (chantier S-01b). */
@Module({
  controllers: [PreuvesPaiementController],
  providers: [PreuvesPaiementService],
})
export class PreuvesPaiementModule {}
