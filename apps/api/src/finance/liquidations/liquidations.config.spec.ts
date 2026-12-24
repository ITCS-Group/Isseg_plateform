import { listConfigIssues } from '../../config/env.validation';
import { lireConfigLiquidations, listerAnomaliesConfigLiquidations } from './liquidations.config';

describe('Configuration des liquidations et mandats (F-04)', () => {
  it('valeurs par défaut : DAF, agence comptable, lecture DAF / contrôle financier / ADMIN', () => {
    expect(lireConfigLiquidations({})).toEqual({
      rolesCreation: ['DAF'],
      rolesMandat: ['AGENT_COMPTABLE'],
      rolesLecture: ['DAF', 'CONTROLEUR_FINANCIER', 'ADMIN'],
    });
  });

  it('surcharge par variable, espaces et doublons retirés', () => {
    expect(
      lireConfigLiquidations({
        LIQUIDATION_ROLES_CREATION: ' DAF , DAF,COMPTABLE ',
        LIQUIDATION_ROLES_LECTURE: 'DIRECTEUR_GENERAL',
      }),
    ).toEqual({
      rolesCreation: ['DAF', 'COMPTABLE'],
      rolesMandat: ['AGENT_COMPTABLE'],
      rolesLecture: ['DIRECTEUR_GENERAL'],
    });
  });

  it('variables absentes : aucune anomalie', () => {
    expect(listerAnomaliesConfigLiquidations({})).toEqual([]);
  });

  it.each([
    ['liste vide', { LIQUIDATION_ROLES_MANDAT: ' , ' }, 'LIQUIDATION_ROLES_MANDAT'],
    ['variable vide', { LIQUIDATION_ROLES_LECTURE: '' }, 'LIQUIDATION_ROLES_LECTURE'],
    ['rôle mal formé', { LIQUIDATION_ROLES_CREATION: 'role-secret' }, 'LIQUIDATION_ROLES_CREATION'],
  ])('anomalie sans la valeur (%s)', (_cas, env, variable) => {
    const anomalies = listerAnomaliesConfigLiquidations(env);
    expect(anomalies).toEqual([expect.stringContaining(variable)]);
    expect(anomalies.join(' ')).not.toContain('role-secret');
  });

  it('les anomalies bloquent le démarrage (env.validation)', () => {
    expect(listConfigIssues({ LIQUIDATION_ROLES_MANDAT: 'agent' })).toEqual([
      expect.stringContaining('LIQUIDATION_ROLES_MANDAT'),
    ]);
  });
});
