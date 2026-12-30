import { listConfigIssues } from '../config/env.validation';
import { lireConfigEmploiDuTemps } from './emploi-du-temps.config';

describe('Configuration de l’emploi du temps', () => {
  it('valeurs par défaut, puis surcharge', () => {
    expect(lireConfigEmploiDuTemps({})).toEqual({
      rolesSaisie: ['SCOLARITE'],
      rolesLecture: ['ADMIN', 'DGA_ETUDES'],
    });
    expect(
      lireConfigEmploiDuTemps({ EMPLOI_DU_TEMPS_ROLES_SAISIE: ' SCOLARITE, SECRETAIRE_DEPARTEMENT,SCOLARITE ' }),
    ).toMatchObject({ rolesSaisie: ['SCOLARITE', 'SECRETAIRE_DEPARTEMENT'] });
  });

  it.each([
    ['EMPLOI_DU_TEMPS_ROLES_SAISIE', 'role-secret'],
    ['EMPLOI_DU_TEMPS_ROLES_LECTURE', ' , '],
  ])('%s=« %s » : anomalie bloquante, sans la valeur', (variable, valeur) => {
    const anomalies = listConfigIssues({ [variable]: valeur });
    expect(anomalies).toEqual([expect.stringContaining(variable)]);
    expect(anomalies.join(' ')).not.toContain('secret');
  });
});
