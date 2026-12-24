import { listConfigIssues } from '../../config/env.validation';
import { lireConfigInstallation, listerAnomaliesConfigInstallation } from './installation.config';

describe('Configuration de l’installation en section (S-04)', () => {
  it('valeurs par défaut', () => {
    expect(lireConfigInstallation({})).toEqual({
      rolesSaisie: ['CHEF_SECTION'],
      rolesLecture: ['ADMIN', 'SCOLARITE', 'DGA_ETUDES', 'DIRECTEUR_GENERAL'],
      rolesAlerte: ['SCOLARITE'],
    });
  });

  it('surcharge par variable, espaces et doublons retirés', () => {
    expect(
      lireConfigInstallation({
        INSTALLATION_ROLES_SAISIE: ' CHEF_SECTION , CHEF_SECTION,SECRETAIRE_DEPARTEMENT ',
        INSTALLATION_ROLES_LECTURE: 'SCOLARITE',
        INSTALLATION_ROLES_ALERTE: 'SCOLARITE,DGA_ETUDES',
      }),
    ).toEqual({
      rolesSaisie: ['CHEF_SECTION', 'SECRETAIRE_DEPARTEMENT'],
      rolesLecture: ['SCOLARITE'],
      rolesAlerte: ['SCOLARITE', 'DGA_ETUDES'],
    });
  });

  it('variables absentes : aucune anomalie', () => {
    expect(listerAnomaliesConfigInstallation({})).toEqual([]);
  });

  it.each([
    ['liste vide', { INSTALLATION_ROLES_SAISIE: ' , ' }, 'INSTALLATION_ROLES_SAISIE'],
    ['variable vide', { INSTALLATION_ROLES_LECTURE: '' }, 'INSTALLATION_ROLES_LECTURE'],
    ['rôle mal formé', { INSTALLATION_ROLES_ALERTE: 'role-secret' }, 'INSTALLATION_ROLES_ALERTE'],
  ])('anomalie sans la valeur (%s)', (_cas, env, variable) => {
    const anomalies = listerAnomaliesConfigInstallation(env);
    expect(anomalies).toEqual([expect.stringContaining(variable)]);
    expect(anomalies.join(' ')).not.toContain('role-secret');
  });

  it('les anomalies bloquent le démarrage (env.validation)', () => {
    expect(listConfigIssues({ INSTALLATION_ROLES_ALERTE: 'scolarite' })).toEqual([
      expect.stringContaining('INSTALLATION_ROLES_ALERTE'),
    ]);
  });
});
