import { Module } from '@nestjs/common';
import { PerimetreModule } from '../academic/perimetre/perimetre.module';
import { PersonnelController } from './personnel.controller';
import { PersonnelService } from './personnel.service';

/**
 * Référentiel du personnel (chantier B-02). Module à part, hors des
 * référentiels académiques : la fiche appartient aux ressources humaines et
 * sert aussi la pédagogie (enseignants), le support IT (techniciens) et la
 * désignation des directeurs de département. `PersonnelService` est exporté
 * pour les modules qui s'y rattacheront (périmètre B-03 notamment).
 */
@Module({
  // Filtre de périmètre des lectures (B-03).
  imports: [PerimetreModule],
  controllers: [PersonnelController],
  providers: [PersonnelService],
  exports: [PersonnelService],
})
export class PersonnelModule {}
