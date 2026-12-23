import {
  CREDITS_OBJECTIF_DIPLOME_DEFAUT,
  listerAnomaliesConfigResultats,
  lireConfigResultats,
} from './resultats-annuels.config';

describe('Configuration des résultats annuels (N-07)', () => {
  it('sans variable : 129 crédits (valeur sourcée), aucune anomalie', () => {
    expect(CREDITS_OBJECTIF_DIPLOME_DEFAUT).toBe(129);
    expect(lireConfigResultats({})).toEqual({ creditsObjectifDiplome: 129 });
    expect(listerAnomaliesConfigResultats({})).toEqual([]);
  });

  it('valeur surchargée', () => {
    const env = { RESULTATS_CREDITS_OBJECTIF_DIPLOME: ' 180 ' };
    expect(lireConfigResultats(env)).toEqual({ creditsObjectifDiplome: 180 });
    expect(listerAnomaliesConfigResultats(env)).toEqual([]);
  });

  it.each(['', 'abc', '0', '12.5', '-3', '1001'])(
    'valeur « %s » refusée au démarrage, sans être citée',
    (valeur) => {
      const anomalies = listerAnomaliesConfigResultats({ RESULTATS_CREDITS_OBJECTIF_DIPLOME: valeur });
      expect(anomalies).toHaveLength(1);
      expect(anomalies[0]).toContain('RESULTATS_CREDITS_OBJECTIF_DIPLOME');
      if (valeur) expect(anomalies[0]).not.toContain(`: ${valeur}`);
    },
  );
});
