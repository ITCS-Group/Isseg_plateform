import { listConfigIssues } from '../../config/env.validation';
import { lireConfigRecettes, listerAnomaliesConfigRecettes } from './recettes.config';

describe('Configuration des ordres de recettes et des subventions (F-05)', () => {
  it('valeurs par défaut (hypothèses de première version)', () => {
    expect(lireConfigRecettes({})).toEqual({
      rolesSaisie: ['DAF'],
      rolesSignataires: ['CONTROLEUR_FINANCIER', 'AGENT_COMPTABLE', 'DIRECTEUR_GENERAL'],
      rolesRecouvrement: ['AGENT_COMPTABLE'],
      rolesLecture: ['DAF', 'CONTROLEUR_FINANCIER', 'AGENT_COMPTABLE', 'DIRECTEUR_GENERAL', 'ADMIN'],
      rolesSubventions: ['DAF', 'AGENT_COMPTABLE'],
      rolesAlerte: ['DAF', 'AGENT_COMPTABLE', 'DIRECTEUR_GENERAL'],
      alerteIntervalleJours: 7,
    });
  });

  it('surcharge par variable, espaces et doublons retirés', () => {
    expect(
      lireConfigRecettes({
        RECETTES_ROLES_SAISIE: ' AGENT_COMPTABLE , AGENT_COMPTABLE,DAF ',
        RECETTES_ROLES_SIGNATAIRES: 'DIRECTEUR_GENERAL',
        SUBVENTIONS_ROLES_ALERTE: 'DAF',
        SUBVENTIONS_ALERTE_INTERVALLE_JOURS: '14',
      }),
    ).toMatchObject({
      rolesSaisie: ['AGENT_COMPTABLE', 'DAF'],
      rolesSignataires: ['DIRECTEUR_GENERAL'],
      rolesAlerte: ['DAF'],
      alerteIntervalleJours: 14,
    });
  });

  it('variables absentes : aucune anomalie', () => {
    expect(listerAnomaliesConfigRecettes({})).toEqual([]);
  });

  it.each([
    ['liste vide', { RECETTES_ROLES_SAISIE: ' , ' }, 'RECETTES_ROLES_SAISIE'],
    ['variable vide', { RECETTES_ROLES_RECOUVREMENT: '' }, 'RECETTES_ROLES_RECOUVREMENT'],
    ['rôle mal formé', { SUBVENTIONS_ROLES_GESTION: 'role-secret' }, 'SUBVENTIONS_ROLES_GESTION'],
    ['lecture mal formée', { RECETTES_ROLES_LECTURE: 'role-secret' }, 'RECETTES_ROLES_LECTURE'],
    ['intervalle non entier', { SUBVENTIONS_ALERTE_INTERVALLE_JOURS: 'role-secret' }, 'SUBVENTIONS_ALERTE'],
    ['intervalle hors bornes', { SUBVENTIONS_ALERTE_INTERVALLE_JOURS: '91' }, 'SUBVENTIONS_ALERTE'],
    ['intervalle nul', { SUBVENTIONS_ALERTE_INTERVALLE_JOURS: '0' }, 'SUBVENTIONS_ALERTE'],
  ])('anomalie sans la valeur (%s)', (_cas, env, variable) => {
    const anomalies = listerAnomaliesConfigRecettes(env);
    expect(anomalies).toEqual([expect.stringContaining(variable)]);
    expect(anomalies.join(' ')).not.toContain('role-secret');
  });

  it('un intervalle invalide garde la valeur par défaut à la lecture', () => {
    expect(lireConfigRecettes({ SUBVENTIONS_ALERTE_INTERVALLE_JOURS: '0' }).alerteIntervalleJours).toBe(7);
  });

  it('les anomalies bloquent le démarrage (env.validation)', () => {
    expect(listConfigIssues({ RECETTES_ROLES_SIGNATAIRES: 'dg' })).toEqual([
      expect.stringContaining('RECETTES_ROLES_SIGNATAIRES'),
    ]);
  });
});
