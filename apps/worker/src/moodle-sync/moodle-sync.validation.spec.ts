import {
  DonneesJobMoodleInvalidesError,
  validerDonneesJobMoodleSync,
} from './moodle-sync.validation';

const EVENT_ID = '8b6f2a1e-4c3d-4f5a-9b8c-7d6e5f4a3b2c';

function donnees(surcharge: Record<string, unknown> = {}) {
  return {
    eventId: EVENT_ID,
    eventType: 'MOODLE_CATEGORIE_SYNC',
    aggregateId: 'b1c2d3e4-0000-4000-8000-000000000001',
    createdAt: '2026-12-23T10:00:00.000Z',
    payload: {
      idnumber: 'b1c2d3e4-0000-4000-8000-000000000001',
      nom: 'Sciences',
    },
    ...surcharge,
  };
}

function problemesDe(valeur: unknown): string[] {
  try {
    validerDonneesJobMoodleSync(valeur);
  } catch (erreur) {
    if (erreur instanceof DonneesJobMoodleInvalidesError)
      return erreur.problemes;
    throw erreur;
  }
  throw new Error('aucune erreur levée');
}

describe('validerDonneesJobMoodleSync', () => {
  it('accepte une enveloppe conforme et renvoie le payload intact', () => {
    const valide = donnees();
    expect(validerDonneesJobMoodleSync(valide)).toEqual({
      eventId: EVENT_ID,
      eventType: 'MOODLE_CATEGORIE_SYNC',
      aggregateId: valide.aggregateId,
      payload: valide.payload,
    });
  });

  it.each([null, 'texte', 42, [donnees()]])(
    'refuse des données qui ne sont pas un objet (%p)',
    (valeur) => {
      expect(problemesDe(valeur)).toEqual(['données : objet attendu']);
    },
  );

  it.each(['MOODLE_INCONNU', 'EmailNotificationRequested', 'toString', 42])(
    'refuse un type inconnu (%p)',
    (eventType) => {
      expect(problemesDe(donnees({ eventType }))[0]).toMatch(
        /^eventType : type inconnu/,
      );
    },
  );

  it.each([null, 'texte', ['a'], undefined])(
    'refuse un payload qui n’est pas un objet (%p)',
    (payload) => {
      expect(problemesDe(donnees({ payload }))).toEqual([
        'payload : objet attendu',
      ]);
    },
  );

  it('liste tous les problèmes, sans recopier de valeur', () => {
    const problemes = problemesDe({
      eventId: 'awa.bah@isseg.test\nfaux=1',
      eventType: 'MOODLE_X',
      aggregateId: '  ',
      payload: 'awa.bah@isseg.test',
    });
    expect(problemes).toHaveLength(4);
    expect(problemes.join(' ')).not.toContain('awa.bah');
    expect(problemes.join(' ')).not.toContain('MOODLE_X');
  });
});
