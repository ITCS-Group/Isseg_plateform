import { listConfigIssues } from '../config/env.validation';
import { lireConfigAdmissionMaster } from './admission-master.config';

describe('Configuration de l’admission en master', () => {
  it('valeurs par défaut, puis surcharge', () => {
    expect(lireConfigAdmissionMaster({})).toEqual({
      rolesGestion: ['DGA_ETUDES'],
      rolesDecision: ['DGA_ETUDES'],
      rolesLecture: ['DIRECTEUR_GENERAL'],
      moyenneMinimum: 5,
      poidsEcrit: 50,
    });
    expect(
      lireConfigAdmissionMaster({
        ADMISSION_MASTER_ROLES_GESTION: ' SCOLARITE,DGA_ETUDES ,SCOLARITE',
        ADMISSION_MASTER_MOYENNE_MINIMUM: '6',
        ADMISSION_MASTER_POIDS_ECRIT: 0,
      }),
    ).toMatchObject({ rolesGestion: ['SCOLARITE', 'DGA_ETUDES'], moyenneMinimum: 6, poidsEcrit: 0 });
  });

  it.each([
    ['ADMISSION_MASTER_ROLES_DECISION', 'role-secret'],
    ['ADMISSION_MASTER_ROLES_LECTURE', ' , '],
    ['ADMISSION_MASTER_MOYENNE_MINIMUM', '0'],
    ['ADMISSION_MASTER_MOYENNE_MINIMUM', '5,5'],
    ['ADMISSION_MASTER_POIDS_ECRIT', '101'],
    ['ADMISSION_MASTER_POIDS_ECRIT', ''],
  ])('%s=« %s » : anomalie bloquante, sans la valeur', (variable, valeur) => {
    const anomalies = listConfigIssues({ [variable]: valeur });
    expect(anomalies).toEqual([expect.stringContaining(variable)]);
    expect(anomalies.join(' ')).not.toContain('secret');
  });
});
