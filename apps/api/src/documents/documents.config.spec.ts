import { listerAnomaliesConfigDocuments, lireConfigDocuments } from './documents.config';

describe('lireConfigDocuments', () => {
  it('secret absent ou blanc : routes internes fermées (null)', () => {
    expect(lireConfigDocuments({})).toEqual({ secretService: null });
    expect(lireConfigDocuments({ DOCUMENTS_SERVICE_SECRET: '   ' })).toEqual({ secretService: null });
  });

  it('secret présent : lu sans les espaces de bord', () => {
    expect(lireConfigDocuments({ DOCUMENTS_SERVICE_SECRET: ' abc ' })).toEqual({ secretService: 'abc' });
  });
});

describe('listerAnomaliesConfigDocuments', () => {
  const long = 'a'.repeat(32);

  it('aucun secret : aucune anomalie, même en production', () => {
    expect(listerAnomaliesConfigDocuments({ NODE_ENV: 'production' })).toEqual([]);
  });

  it('hors production : secret court accepté', () => {
    expect(listerAnomaliesConfigDocuments({ DOCUMENTS_SERVICE_SECRET: 'dev' })).toEqual([]);
  });

  it('caractère de contrôle refusé partout', () => {
    expect(listerAnomaliesConfigDocuments({ DOCUMENTS_SERVICE_SECRET: 'ab\u0007cd' })).toHaveLength(1);
  });

  it('production : valeur d’exemple et secret trop court refusés', () => {
    const exemple = listerAnomaliesConfigDocuments({
      NODE_ENV: 'production',
      DOCUMENTS_SERVICE_SECRET: 'CHANGE_ME_' + long,
    });
    expect(exemple).toEqual(["DOCUMENTS_SERVICE_SECRET : valeur d'exemple non remplacée"]);
    expect(
      listerAnomaliesConfigDocuments({ NODE_ENV: 'production', DOCUMENTS_SERVICE_SECRET: 'court' }),
    ).toHaveLength(1);
    expect(
      listerAnomaliesConfigDocuments({ NODE_ENV: 'production', DOCUMENTS_SERVICE_SECRET: long }),
    ).toEqual([]);
  });

  it('les messages ne contiennent jamais la valeur', () => {
    const secret = 'secret-tres-particulier';
    const anomalies = listerAnomaliesConfigDocuments({
      NODE_ENV: 'production',
      DOCUMENTS_SERVICE_SECRET: secret,
    });
    expect(anomalies.join(' ')).not.toContain(secret);
  });
});
