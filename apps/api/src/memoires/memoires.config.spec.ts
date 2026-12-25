import { listConfigIssues } from '../config/env.validation';
import { lireConfigMemoires, listerAnomaliesConfigMemoires } from './memoires.config';

describe('Configuration des mémoires (R-01)', () => {
  it('valeurs par défaut', () => {
    expect(lireConfigMemoires({})).toEqual({
      rolesGestion: ['DGA_ETUDES'],
      rolesDecisionSujet: ['DGA_ETUDES'],
      rolesLecture: ['DIRECTEUR_GENERAL'],
      juryMinimum: 3,
      seuilRessemblance: 45,
    });
    expect(listerAnomaliesConfigMemoires({})).toEqual([]);
  });

  it('surcharge par variable', () => {
    const env = {
      MEMOIRES_ROLES_DECISION_SUJET: ' CHEF_DEPARTEMENT , DGA_ETUDES,DGA_ETUDES ',
      MEMOIRES_JURY_MINIMUM: '2',
      MEMOIRES_SEUIL_RESSEMBLANCE: '100',
    };
    expect(listerAnomaliesConfigMemoires(env)).toEqual([]);
    expect(lireConfigMemoires(env)).toMatchObject({
      rolesDecisionSujet: ['CHEF_DEPARTEMENT', 'DGA_ETUDES'],
      juryMinimum: 2,
      seuilRessemblance: 100,
    });
  });

  it.each([
    ['MEMOIRES_ROLES_GESTION', 'role-secret'],
    ['MEMOIRES_ROLES_LECTURE', ' , '],
    ['MEMOIRES_JURY_MINIMUM', '0'],
    ['MEMOIRES_JURY_MINIMUM', ''],
    ['MEMOIRES_SEUIL_RESSEMBLANCE', '9'],
    ['MEMOIRES_SEUIL_RESSEMBLANCE', '0.5'],
  ])('%s=« %s » : anomalie bloquante, sans la valeur', (variable, valeur) => {
    const anomalies = listConfigIssues({ [variable]: valeur });
    expect(anomalies).toEqual([expect.stringContaining(variable)]);
    expect(anomalies.join(' ')).not.toContain('secret');
  });
});
