import { listConfigIssues } from '../config/env.validation';
import { lireConfigMoodle, listerAnomaliesConfigMoodle } from './moodle.config';

describe('lireConfigMoodle', () => {
  it('désactivée par défaut, sans URL', () => {
    expect(lireConfigMoodle({})).toEqual({ actif: false, urlPublique: null });
  });

  it.each(['true', 'TRUE', '1', 'oui'])('LMS_MOODLE_ACTIF=%s → active', (valeur) => {
    expect(lireConfigMoodle({ LMS_MOODLE_ACTIF: valeur }).actif).toBe(true);
  });

  it.each(['false', '0', 'non', '', 'peut-être'])('LMS_MOODLE_ACTIF=%s → désactivée', (valeur) => {
    expect(lireConfigMoodle({ LMS_MOODLE_ACTIF: valeur }).actif).toBe(false);
  });

  it("retire les barres finales de l'URL publique", () => {
    expect(
      lireConfigMoodle({ MOODLE_URL_PUBLIQUE: ' https://moodle.isseg.edu.gn/lms// ' }).urlPublique,
    ).toBe('https://moodle.isseg.edu.gn/lms');
  });
});

describe('listerAnomaliesConfigMoodle', () => {
  it('configuration absente : aucune anomalie (option désactivée)', () => {
    expect(listerAnomaliesConfigMoodle({})).toEqual([]);
  });

  it('valeur booléenne inconnue refusée, sans citer la valeur', () => {
    const anomalies = listerAnomaliesConfigMoodle({ LMS_MOODLE_ACTIF: 'peut-être' });
    expect(anomalies).toEqual(['LMS_MOODLE_ACTIF : valeur attendue true ou false']);
  });

  it('option active sans URL publique : démarrage refusé', () => {
    expect(listerAnomaliesConfigMoodle({ LMS_MOODLE_ACTIF: 'true' })).toEqual([
      'MOODLE_URL_PUBLIQUE : absent ou vide (obligatoire avec LMS_MOODLE_ACTIF=true)',
    ]);
  });

  it('option active avec URL valide : aucune anomalie', () => {
    expect(
      listerAnomaliesConfigMoodle({
        LMS_MOODLE_ACTIF: 'true',
        MOODLE_URL_PUBLIQUE: 'http://localhost:8080',
      }),
    ).toEqual([]);
  });

  it.each([
    'moodle.isseg.edu.gn',
    'ftp://moodle.isseg.edu.gn',
    'https://admin:secret@moodle.isseg.edu.gn',
    'https://moodle.isseg.edu.gn/?lang=fr',
    'https://moodle.isseg.edu.gn/#cours',
  ])('URL refusée : %s (valeur jamais citée)', (url) => {
    const anomalies = listerAnomaliesConfigMoodle({ LMS_MOODLE_ACTIF: 'true', MOODLE_URL_PUBLIQUE: url });
    expect(anomalies).toHaveLength(1);
    expect(anomalies[0]).toMatch(/^MOODLE_URL_PUBLIQUE : URL http\(s\) attendue/);
    expect(anomalies[0]).not.toContain(url);
  });

  it('https obligatoire en production', () => {
    expect(
      listerAnomaliesConfigMoodle({
        NODE_ENV: 'production',
        LMS_MOODLE_ACTIF: 'true',
        MOODLE_URL_PUBLIQUE: 'http://moodle.isseg.edu.gn',
      }),
    ).toEqual(['MOODLE_URL_PUBLIQUE : https obligatoire en production']);
  });

  it('branchée sur la validation globale du démarrage', () => {
    expect(listConfigIssues({ LMS_MOODLE_ACTIF: 'true' })).toContain(
      'MOODLE_URL_PUBLIQUE : absent ou vide (obligatoire avec LMS_MOODLE_ACTIF=true)',
    );
  });
});
