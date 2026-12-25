import {
  lireConfigServeurHttp,
  listerAnomaliesConfigServeurHttp,
  reglerServeurHttp,
} from './serveur-http.config';

const env = (valeur: string) => ({ HTTP_CONNEXION_INACTIVE_S: valeur });

describe('connexions HTTP inactives', () => {
  it('65 s par défaut, au-delà des 60 s usuelles des proxys', () => {
    expect(lireConfigServeurHttp({})).toEqual({ connexionInactiveMs: 65_000 });
    expect(lireConfigServeurHttp(env(' 120 '))).toEqual({ connexionInactiveMs: 120_000 });
  });

  it('refuse une valeur invalide sans la citer', () => {
    for (const valeur of ['0', '4', '601', '65s', '-1']) {
      const [anomalie, ...reste] = listerAnomaliesConfigServeurHttp(env(valeur));
      expect(anomalie).toBe('HTTP_CONNEXION_INACTIVE_S : entier attendu entre 5 et 600');
      expect(reste).toEqual([]);
    }
    expect(listerAnomaliesConfigServeurHttp({})).toEqual([]);
    expect(listerAnomaliesConfigServeurHttp(env('75'))).toEqual([]);
  });

  it('règle le serveur', () => {
    const serveur = { keepAliveTimeout: 5_000 };
    reglerServeurHttp(serveur, { connexionInactiveMs: 65_000 });
    expect(serveur.keepAliveTimeout).toBe(65_000);
  });
});
