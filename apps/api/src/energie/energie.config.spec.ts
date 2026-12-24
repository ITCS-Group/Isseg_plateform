import { listConfigIssues } from '../config/env.validation';
import { lireConfigEnergie, listerAnomaliesConfigEnergie } from './energie.config';

describe('Configuration de l’énergie (MB-02)', () => {
  it('valeurs par défaut : chargé des travaux en saisie, alerte au chargé et à la DAF, seuil 25 %', () => {
    expect(lireConfigEnergie({})).toEqual({
      rolesSaisie: ['CHARGE_TRAVAUX'],
      rolesGestion: ['ADMIN', 'CHARGE_TRAVAUX'],
      rolesLecture: ['DAF', 'DIRECTEUR_GENERAL'],
      rolesAlerte: ['CHARGE_TRAVAUX', 'DAF'],
      seuilAlertePourcent: 25,
    });
  });

  it('surcharge par variable, espaces et doublons retirés', () => {
    expect(
      lireConfigEnergie({
        ENERGIE_ROLES_SAISIE: ' CHARGE_TRAVAUX , TECHNICIEN, TECHNICIEN ',
        ENERGIE_ROLES_GESTION: 'ADMIN',
        ENERGIE_ROLES_LECTURE: 'DIRECTEUR_GENERAL',
        ENERGIE_ROLES_ALERTE: 'DAF',
        ENERGIE_SEUIL_ALERTE_POURCENT: ' 30 ',
      }),
    ).toEqual({
      rolesSaisie: ['CHARGE_TRAVAUX', 'TECHNICIEN'],
      rolesGestion: ['ADMIN'],
      rolesLecture: ['DIRECTEUR_GENERAL'],
      rolesAlerte: ['DAF'],
      seuilAlertePourcent: 30,
    });
  });

  it('variables absentes : aucune anomalie', () => {
    expect(listerAnomaliesConfigEnergie({})).toEqual([]);
  });

  it.each([
    ['liste vide', { ENERGIE_ROLES_ALERTE: ' , ' }, 'ENERGIE_ROLES_ALERTE'],
    ['rôle mal formé', { ENERGIE_ROLES_SAISIE: 'chef-secret' }, 'ENERGIE_ROLES_SAISIE'],
    ['seuil vide', { ENERGIE_SEUIL_ALERTE_POURCENT: '' }, 'ENERGIE_SEUIL_ALERTE_POURCENT'],
    ['seuil nul', { ENERGIE_SEUIL_ALERTE_POURCENT: '0' }, 'ENERGIE_SEUIL_ALERTE_POURCENT'],
    ['seuil à 100', { ENERGIE_SEUIL_ALERTE_POURCENT: '100' }, 'ENERGIE_SEUIL_ALERTE_POURCENT'],
    ['seuil décimal', { ENERGIE_SEUIL_ALERTE_POURCENT: '12.5' }, 'ENERGIE_SEUIL_ALERTE_POURCENT'],
  ])('anomalie sans la valeur (%s)', (_cas, env, variable) => {
    const anomalies = listerAnomaliesConfigEnergie(env);
    expect(anomalies).toEqual([expect.stringContaining(variable)]);
    expect(anomalies.join(' ')).not.toContain('chef-secret');
  });

  it('les anomalies bloquent le démarrage (env.validation)', () => {
    expect(listConfigIssues({ ENERGIE_SEUIL_ALERTE_POURCENT: 'beaucoup' })).toEqual([
      expect.stringContaining('ENERGIE_SEUIL_ALERTE_POURCENT'),
    ]);
  });
});
