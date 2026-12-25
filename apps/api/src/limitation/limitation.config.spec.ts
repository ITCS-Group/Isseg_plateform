import { lireConfigLimitation, listerAnomaliesConfigLimitation } from './limitation.config';

describe('Configuration de la limitation des requêtes (P0.2)', () => {
  it('sans variable : quotas par défaut, aucun proxy cru', () => {
    const config = lireConfigLimitation({});
    expect(config.stockage).toBe('memoire');
    expect(config.proxysDeConfiance).toEqual([]);
    expect(config.quotas.connexionCompteIp).toEqual({ max: 5, fenetreMs: 60_000 });
    expect(config.quotas.connexionEchecsIp).toEqual({ max: 75, fenetreMs: 900_000 });
    expect(listerAnomaliesConfigLimitation({})).toEqual([]);
  });

  it('appareil connu : 90 jours par défaut, 0 le désactive, valeur invalide refusée', () => {
    expect(lireConfigLimitation({}).appareilConnuJours).toBe(90);
    expect(lireConfigLimitation({ APPAREIL_CONNU_JOURS: '0' }).appareilConnuJours).toBe(0);
    expect(listerAnomaliesConfigLimitation({ APPAREIL_CONNU_JOURS: '0' })).toEqual([]);
    expect(listerAnomaliesConfigLimitation({ APPAREIL_CONNU_JOURS: '400' })).toHaveLength(1);
  });

  it('compteurs partagés par défaut en production', () => {
    expect(lireConfigLimitation({ NODE_ENV: 'production' }).stockage).toBe('redis');
    expect(
      lireConfigLimitation({ NODE_ENV: 'production', LIMITATION_STOCKAGE: 'memoire' }).stockage,
    ).toBe('memoire');
  });

  it.each(['0', '-1', '12abc', '1e3', '100001'])('refuse le quota « %s »', (valeur) => {
    const env = { LIMITE_LECTURE_PAR_MINUTE: valeur };
    expect(listerAnomaliesConfigLimitation(env)).toEqual([
      'LIMITE_LECTURE_PAR_MINUTE : entier attendu entre 1 et 100000',
    ]);
    expect(lireConfigLimitation(env).quotas.lecture.max).toBe(300);
  });

  it('refuse un stockage inconnu', () => {
    expect(listerAnomaliesConfigLimitation({ LIMITATION_STOCKAGE: 'fichier' })).toHaveLength(1);
  });

  it.each([
    '10.0.0.5',
    '10.0.0.0/8',
    'fc00::/7',
    '::1',
    'loopback, 172.18.0.0/16',
  ])('accepte les proxys « %s »', (valeur) => {
    expect(listerAnomaliesConfigLimitation({ PROXYS_DE_CONFIANCE: valeur })).toEqual([]);
  });

  // Une valeur trop large reviendrait à croire n'importe quel client.
  it.each(['true', '*', '1', '0.0.0.0/0', '::/0', '10.0.0.0/33', '10.0.0.0/', '10.0.0.0/8/1', 'proxy.local'])(
    'refuse le proxy « %s »',
    (valeur) => {
      const env = { PROXYS_DE_CONFIANCE: `loopback,${valeur}` };
      expect(listerAnomaliesConfigLimitation(env)).toHaveLength(1);
      expect(lireConfigLimitation(env).proxysDeConfiance).toEqual(['loopback']);
    },
  );
});
