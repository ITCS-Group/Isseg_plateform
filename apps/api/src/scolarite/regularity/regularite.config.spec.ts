import { listerAnomaliesConfigRegularite, lireConfigRegularite } from './regularite.config';

describe('regularite.config (S-01b)', () => {
  it('toutes les règles actives par défaut', () => {
    expect(lireConfigRegularite({})).toEqual({
      inscriptionExigePreuvePaiement: true,
      regulariteExigePreuvePaiement: true,
      regulariteBloqueeParAbandon: true,
      dossierExigePiecesCompletes: true,
      regulariteBloqueeParConge: true,
    });
    expect(listerAnomaliesConfigRegularite({})).toEqual([]);
  });

  it('chaque règle se débraye par une valeur fausse explicite', () => {
    expect(
      lireConfigRegularite({
        SCOLARITE_INSCRIPTION_PREUVE_PAIEMENT_OBLIGATOIRE: 'false',
        SCOLARITE_REGULARITE_PREUVE_PAIEMENT: ' FALSE ',
        SCOLARITE_REGULARITE_ABANDON_BLOQUANT: '0',
        SCOLARITE_DOSSIER_PIECES_OBLIGATOIRES: 'non',
        SCOLARITE_REGULARITE_CONGE_BLOQUANT: 'non',
      }),
    ).toEqual({
      inscriptionExigePreuvePaiement: false,
      regulariteExigePreuvePaiement: false,
      regulariteBloqueeParAbandon: false,
      dossierExigePiecesCompletes: false,
      regulariteBloqueeParConge: false,
    });
  });

  it('valeur ni vraie ni fausse : anomalie bloquante, sans citer la valeur', () => {
    const anomalies = listerAnomaliesConfigRegularite({ SCOLARITE_REGULARITE_PREUVE_PAIEMENT: 'peut-être' });
    expect(anomalies).toEqual(['SCOLARITE_REGULARITE_PREUVE_PAIEMENT : valeur attendue true ou false']);
    expect(anomalies.join()).not.toContain('peut-être');
  });
});
