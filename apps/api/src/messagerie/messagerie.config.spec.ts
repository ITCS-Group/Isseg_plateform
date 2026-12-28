import { lireConfigMessagerie, listerAnomaliesConfigMessagerie } from './messagerie.config';

describe('Limites de la messagerie (P1.4)', () => {
  it('valeurs par défaut', () => {
    expect(lireConfigMessagerie({})).toEqual({
      destinatairesMax: 50,
      destinatairesParHeure: 200,
      contenuMax: 5_000,
      piecesMax: 5,
    });
    expect(listerAnomaliesConfigMessagerie({ MESSAGERIE_CONTENU_MAX: '' })).toEqual([]);
  });

  it.each([
    ['MESSAGERIE_DESTINATAIRES_MAX', '1001'],
    ['MESSAGERIE_DESTINATAIRES_PAR_HEURE', '0'],
    ['MESSAGERIE_CONTENU_MAX', '5k'],
    ['MESSAGERIE_PIECES_MAX', '21'],
  ])('refuse %s=%s, sans citer la valeur', (cle, valeur) => {
    const anomalies = listerAnomaliesConfigMessagerie({ [cle]: valeur });
    expect(anomalies).toEqual([expect.stringMatching(new RegExp(`^${cle} : entier attendu entre 1 et \\d+$`))]);
  });
});
