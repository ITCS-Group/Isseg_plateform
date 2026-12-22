import { MoodleSyncService } from '../src/lms-moodle/moodle-sync.service';

/**
 * `MoodleSyncService` désactivé (`LMS_MOODLE_ACTIF=false`, valeur par défaut)
 * pour les tests des services métier : aucune lecture ni écriture en base,
 * comportement métier identique à celui d'avant l'intégration Moodle.
 */
export function makeMoodleSyncInactif(): MoodleSyncService {
  return new MoodleSyncService({ actif: false, urlPublique: null });
}
