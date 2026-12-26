import { Module } from '@nestjs/common';
import { LienMoodleController } from './lien-moodle.controller';
import { LienMoodleService } from './lien-moodle.service';
import { MoodleController } from './moodle.controller';
import { MoodleSyncModule } from './moodle-sync.module';
import { ResynchronisationMoodleService } from './resynchronisation-moodle.service';

/**
 * Intégration LMS Moodle côté API (chantier B-10b) : lien vers le cours
 * Moodle d'un cours-classe et relance manuelle d'une synchronisation.
 *
 * Flux : services métier → `OutboxEvent` (dans la transaction métier) →
 * relais d'outbox (B-05a) → file BullMQ `moodle-sync` → worker (B-10c) →
 * `services/moodle-service` → Moodle. Activé par `LMS_MOODLE_ACTIF`.
 */
@Module({
  imports: [MoodleSyncModule],
  controllers: [LienMoodleController, MoodleController],
  providers: [LienMoodleService, ResynchronisationMoodleService],
  // Liens de la liste des cours de l'étudiant (pedagogie/cours-classe).
  exports: [LienMoodleService],
})
export class LmsMoodleModule {}
