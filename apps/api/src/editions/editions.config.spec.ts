import { listConfigIssues } from '../config/env.validation';
import { lireConfigEditions, listerAnomaliesConfigEditions } from './editions.config';

describe('Configuration des Éditions (E-01)', () => {
  it('valeurs par défaut', () => {
    expect(lireConfigEditions({})).toEqual({
      rolesGestion: ['RESPONSABLE_PUBLICATIONS'],
      rolesDecision: ['DGA_RECHERCHE'],
      rolesLecture: ['DIRECTEUR_INNOVATION', 'DIRECTEUR_GENERAL'],
      revues: ['Pesso', 'Faisceau'],
      avisMinimum: 1,
      typesIsbnObligatoire: ['OUVRAGE'],
    });
    expect(listerAnomaliesConfigEditions({})).toEqual([]);
  });

  it('surcharge par variable, espaces et doublons retirés', () => {
    const env = {
      EDITIONS_ROLES_DECISION: ' DIRECTEUR_GENERAL , DIRECTEUR_GENERAL ',
      EDITIONS_REVUES: 'Pesso, Revue des sciences',
      EDITIONS_AVIS_MINIMUM: '0',
      EDITIONS_TYPES_ISBN_OBLIGATOIRE: 'OUVRAGE,AUTRE',
    };
    expect(listerAnomaliesConfigEditions(env)).toEqual([]);
    expect(lireConfigEditions(env)).toMatchObject({
      rolesDecision: ['DIRECTEUR_GENERAL'],
      revues: ['Pesso', 'Revue des sciences'],
      avisMinimum: 0,
      typesIsbnObligatoire: ['OUVRAGE', 'AUTRE'],
    });
  });

  it.each([
    ['EDITIONS_ROLES_GESTION', 'chef-secret'],
    ['EDITIONS_ROLES_LECTURE', ' , '],
    ['EDITIONS_REVUES', ''],
    ['EDITIONS_AVIS_MINIMUM', '11'],
    ['EDITIONS_AVIS_MINIMUM', ''],
    ['EDITIONS_TYPES_ISBN_OBLIGATOIRE', 'LIVRE-SECRET'],
  ])('%s=« %s » : anomalie bloquante, sans la valeur', (variable, valeur) => {
    const anomalies = listConfigIssues({ [variable]: valeur });
    expect(anomalies).toEqual([expect.stringContaining(variable)]);
    expect(anomalies.join(' ')).not.toMatch(/secret/i);
  });
});
