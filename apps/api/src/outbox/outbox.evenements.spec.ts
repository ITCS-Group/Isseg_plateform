import {
  MOODLE_CATEGORIE_SYNC,
  MOODLE_COURS_SYNC,
  MOODLE_DESINSCRIPTION_SYNC,
  MOODLE_INSCRIPTION_SYNC,
  MOODLE_UTILISATEUR_SYNC,
} from '../lms-moodle/moodle-sync.events';
import { TRANSITION_EVENT_TYPE } from '../scolarite/registration/state-machine';
import {
  FILES_OUTBOX,
  OPTIONS_FILES_OUTBOX,
  REGISTRE_EVENEMENTS_OUTBOX,
  registreOutboxParDefaut,
  TYPES_EVENEMENTS_NON_REESSAYABLES,
} from './outbox.evenements';

describe("Registre des événements d'outbox", () => {
  it("déclare tous les types écrits par le workflow d'inscription (sans file à ce jour)", () => {
    for (const type of Object.values(TRANSITION_EVENT_TYPE)) {
      expect(REGISTRE_EVENEMENTS_OUTBOX).toHaveProperty([type as string], { file: null });
    }
  });

  it('envoie les e-mails dans la file notifications-email', () => {
    expect(REGISTRE_EVENEMENTS_OUTBOX.EmailNotificationRequested.file).toBe('notifications-email');
  });

  it('garde les noms de files attendus par le worker', () => {
    expect(FILES_OUTBOX).toEqual({
      NOTIFICATIONS_EMAIL: 'notifications-email',
      MOODLE_SYNC: 'moodle-sync',
      DOCUMENTS_PDF: 'documents-pdf',
    });
  });

  it('achemine les demandes de génération de documents vers la file documents-pdf (B-06)', () => {
    expect(REGISTRE_EVENEMENTS_OUTBOX.DocumentGenerationDemandee.file).toBe('documents-pdf');
    // Génération idempotente côté API : réessais autorisés, type réessayable.
    expect(OPTIONS_FILES_OUTBOX['documents-pdf']).toEqual({ tentatives: 3, delaiReessaiMs: 30_000 });
    expect(TYPES_EVENEMENTS_NON_REESSAYABLES).not.toContain('DocumentGenerationDemandee');
  });

  it('définit des options de job pour chaque file', () => {
    for (const file of Object.values(FILES_OUTBOX)) {
      expect(OPTIONS_FILES_OUTBOX[file].tentatives).toBeGreaterThanOrEqual(1);
      expect(OPTIONS_FILES_OUTBOX[file].delaiReessaiMs).toBeGreaterThan(0);
    }
  });

  it('liste des types non réessayables : vide à ce jour, et limitée à des types déclarés', () => {
    expect(TYPES_EVENEMENTS_NON_REESSAYABLES).toEqual([]);
    for (const type of registreOutboxParDefaut.nonReessayables) {
      expect(REGISTRE_EVENEMENTS_OUTBOX).toHaveProperty([type]);
    }
  });
});

describe('registre — événements Moodle (B-10b)', () => {
  it.each([
    MOODLE_UTILISATEUR_SYNC,
    MOODLE_CATEGORIE_SYNC,
    MOODLE_COURS_SYNC,
    MOODLE_INSCRIPTION_SYNC,
    MOODLE_DESINSCRIPTION_SYNC,
  ])('%s est acheminé vers la file moodle-sync', (type) => {
    expect(REGISTRE_EVENEMENTS_OUTBOX[type as keyof typeof REGISTRE_EVENEMENTS_OUTBOX]).toEqual({
      file: FILES_OUTBOX.MOODLE_SYNC,
    });
  });
});
