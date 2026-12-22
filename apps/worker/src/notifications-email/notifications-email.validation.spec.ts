import {
  DonneesJobInvalidesError,
  validerDonneesJobEmail,
} from './notifications-email.validation';

function donnees(
  payload: Record<string, unknown> = {},
  racine: Record<string, unknown> = {},
) {
  return {
    eventId: '8b6f2a1e-4c3d-4f5a-9b8c-7d6e5f4a3b2c',
    eventType: 'NOTIFICATION_EMAIL',
    aggregateId: 'dossier-42',
    payload: {
      destinataires: ['etudiant@isseg.test'],
      sujet: 'Votre dossier',
      texte: 'Bonjour',
      ...payload,
    },
    ...racine,
  };
}

function problemesDe(valeur: unknown): string[] {
  try {
    validerDonneesJobEmail(valeur);
  } catch (erreur) {
    if (erreur instanceof DonneesJobInvalidesError) return erreur.problemes;
    throw erreur;
  }
  throw new Error('aucune erreur levée');
}

describe('validerDonneesJobEmail', () => {
  it('accepte des données conformes au contrat et ne garde que les champs connus', () => {
    const valide = validerDonneesJobEmail(
      donnees(
        { html: '<p>Bonjour</p>', piecesJointes: ['/etc/passwd'] },
        { inconnu: 1 },
      ),
    );
    expect(valide).toEqual({
      eventId: '8b6f2a1e-4c3d-4f5a-9b8c-7d6e5f4a3b2c',
      eventType: 'NOTIFICATION_EMAIL',
      aggregateId: 'dossier-42',
      payload: {
        destinataires: ['etudiant@isseg.test'],
        sujet: 'Votre dossier',
        texte: 'Bonjour',
        html: '<p>Bonjour</p>',
      },
    });
  });

  it('traite html null comme absent', () => {
    expect(
      validerDonneesJobEmail(donnees({ html: null })).payload,
    ).not.toHaveProperty('html');
  });

  it.each([null, 'texte', 42, []])(
    'refuse des données qui ne sont pas un objet (%j)',
    (valeur) => {
      expect(problemesDe(valeur)).toEqual(['données : objet attendu']);
    },
  );

  it('exige eventId, eventType, aggregateId et payload', () => {
    expect(problemesDe({ eventId: '', eventType: 3 })).toEqual([
      'eventId : chaîne non vide attendue',
      'eventType : chaîne non vide attendue',
      'aggregateId : chaîne non vide attendue',
      'payload : objet attendu',
    ]);
  });

  it("restreint la forme de l'eventId (il entre dans le Message-ID)", () => {
    expect(
      problemesDe(donnees({}, { eventId: 'evt-1\r\nBcc: x@y.test' })),
    ).toEqual(['eventId : lettres, chiffres et _ . : - uniquement']);
  });

  it('exige de 1 à 50 destinataires', () => {
    expect(problemesDe(donnees({ destinataires: [] }))).toEqual([
      'payload.destinataires : 1 à 50 adresses attendues',
    ]);
    const cinquante = Array.from({ length: 50 }, (_, i) => `e${i}@isseg.test`);
    expect(
      validerDonneesJobEmail(donnees({ destinataires: cinquante })).payload
        .destinataires,
    ).toHaveLength(50);
    expect(
      problemesDe(donnees({ destinataires: [...cinquante, 'e50@isseg.test'] })),
    ).toEqual(['payload.destinataires : 1 à 50 adresses attendues']);
    expect(
      problemesDe(donnees({ destinataires: 'etudiant@isseg.test' })),
    ).toEqual(['payload.destinataires : tableau attendu']);
  });

  it('refuse les adresses invalides sans les recopier', () => {
    const problemes = problemesDe(
      donnees({
        destinataires: [
          'ok@isseg.test',
          'pas-une-adresse',
          'a@b.test, intrus@ailleurs.test',
          'a@b.test\r\nBcc: intrus@ailleurs.test',
          'Nom <a@b.test>',
          42,
        ],
      }),
    );
    expect(problemes).toEqual(
      [1, 2, 3, 4, 5].map(
        (i) => `payload.destinataires[${i}] : adresse invalide`,
      ),
    );
    expect(problemes.join(' ')).not.toContain('intrus');
  });

  it('contrôle le sujet, le texte et le html', () => {
    expect(
      problemesDe(donnees({ sujet: '  ', texte: undefined, html: 3 })),
    ).toEqual([
      'payload.sujet : chaîne non vide attendue',
      'payload.texte : chaîne non vide attendue',
      'payload.html : chaîne non vide attendue si présent',
    ]);
    expect(problemesDe(donnees({ sujet: 'Sujet\r\nBcc: x@y.test' }))).toEqual([
      'payload.sujet : retour à la ligne interdit',
    ]);
    expect(
      problemesDe(
        donnees({ sujet: 'x'.repeat(256), texte: 'x'.repeat(100_001) }),
      ),
    ).toEqual([
      'payload.sujet : 255 caractères au plus',
      'payload.texte : 100000 caractères au plus',
    ]);
    expect(problemesDe(donnees({ html: 'x'.repeat(500_001) }))).toEqual([
      'payload.html : 500000 caractères au plus',
    ]);
  });

  it("ne cite aucune valeur dans le message d'erreur", () => {
    const erreur = (() => {
      try {
        validerDonneesJobEmail(
          donnees({
            destinataires: ['secret-invalide'],
            sujet: 'Sujet\nconfidentiel',
          }),
        );
      } catch (e) {
        return e as Error;
      }
      throw new Error('aucune erreur levée');
    })();
    expect(erreur.message).not.toContain('secret-invalide');
    expect(erreur.message).not.toContain('confidentiel');
  });
});
