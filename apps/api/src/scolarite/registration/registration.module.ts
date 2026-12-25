import { Module } from '@nestjs/common';
import { LoanRulesModule } from '../../bibliotheque/common/loan-rules.module';
import { MoodleSyncModule } from '../../lms-moodle/moodle-sync.module';
import { RegularityModule } from '../regularity/regularity.module';
import { DossierInscriptionCreationService } from './dossier-inscription-creation.service';
import { DossierInscriptionQueryService } from './dossier-inscription-query.service';
import { RegistrationController } from './registration.controller';
import { RegistrationWorkflowService } from './registration-workflow.service';

/**
 * Module du workflow d'inscription (B1.1) + lecture (listing/stats) + création
 * d'un dossier à l'état BROUILLON (P0-05).
 *
 * Expose le service de transition, le service de lecture, et son contrôleur
 * HTTP mince. Les guards (JWT, Roles) et le ValidationPipe sont globaux
 * (AppModule/main.ts). PrismaService est fourni globalement par PrismaModule
 * (@Global).
 */
@Module({
  // Règles de prêt : nécessaires à l'auto-abonnement Bibliothèque à l'inscription.
  // Synchronisation Moodle de l'étudiant inscrit (B-10b).
  // Configuration de régularité : preuve de paiement exigée pour INSCRIT (S-01b).
  imports: [LoanRulesModule, MoodleSyncModule, RegularityModule],
  controllers: [RegistrationController],
  providers: [
    RegistrationWorkflowService,
    DossierInscriptionQueryService,
    DossierInscriptionCreationService,
  ],
  // Création d'un dossier : utilisée par l'import Parcoursup (S-02).
  exports: [RegistrationWorkflowService, DossierInscriptionCreationService],
})
export class RegistrationModule {}
