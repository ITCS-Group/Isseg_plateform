import { listConfigIssues } from '../../config/env.validation';
import { lireConfigMarches, listerAnomaliesConfigMarches } from './marches.config';

describe('Configuration des marchés publics (F-06)', () => {
  it('valeurs par défaut : responsable des marchés, lecture finance / direction / ADMIN, délais, saisie libre', () => {
    expect(lireConfigMarches({})).toEqual({
      rolesGestion: ['RESPONSABLE_MARCHES'],
      rolesLecture: ['DAF', 'CONTROLEUR_FINANCIER', 'DIRECTEUR_GENERAL', 'ADMIN'],
      delaisJours: { PLANIFIE: 30, EN_PASSATION: 60, ATTRIBUE: 15, EN_EXECUTION: 90, CONTROLE: 15 },
      alerteIntervalleJours: 2,
      types: [],
      modesPassation: [],
    });
  });

  it('surcharge par variable, espaces et doublons retirés', () => {
    const config = lireConfigMarches({
      MARCHES_ROLES_GESTION: ' RESPONSABLE_MARCHES , DAF,DAF ',
      MARCHES_ROLES_LECTURE: 'ADMIN',
      MARCHES_DELAI_JOURS_EN_PASSATION: '45',
      MARCHES_ALERTE_INTERVALLE_JOURS: '7',
      MARCHES_TYPES: 'FOURNITURES, TRAVAUX',
      MARCHES_MODES_PASSATION: 'MODE_A',
    });
    expect(config).toMatchObject({
      rolesGestion: ['RESPONSABLE_MARCHES', 'DAF'],
      rolesLecture: ['ADMIN'],
      alerteIntervalleJours: 7,
      types: ['FOURNITURES', 'TRAVAUX'],
      modesPassation: ['MODE_A'],
    });
    expect(config.delaisJours).toMatchObject({ EN_PASSATION: 45, PLANIFIE: 30 });
  });

  it('variables absentes, ou référentiels vides : aucune anomalie', () => {
    expect(listerAnomaliesConfigMarches({})).toEqual([]);
    expect(listerAnomaliesConfigMarches({ MARCHES_TYPES: '', MARCHES_MODES_PASSATION: ' ' })).toEqual([]);
  });

  it.each([
    ['liste de rôles vide', { MARCHES_ROLES_GESTION: ' , ' }, 'MARCHES_ROLES_GESTION'],
    ['rôle mal formé', { MARCHES_ROLES_LECTURE: 'role-secret' }, 'MARCHES_ROLES_LECTURE'],
    ['code de type mal formé', { MARCHES_TYPES: 'role-secret' }, 'MARCHES_TYPES'],
    ['code de mode mal formé', { MARCHES_MODES_PASSATION: 'role-secret' }, 'MARCHES_MODES_PASSATION'],
    ['délai nul', { MARCHES_DELAI_JOURS_CONTROLE: '0' }, 'MARCHES_DELAI_JOURS_CONTROLE'],
    ['délai trop long', { MARCHES_DELAI_JOURS_PLANIFIE: '731' }, 'MARCHES_DELAI_JOURS_PLANIFIE'],
    ['intervalle non entier', { MARCHES_ALERTE_INTERVALLE_JOURS: '1.5' }, 'MARCHES_ALERTE_INTERVALLE_JOURS'],
  ])('anomalie sans la valeur (%s)', (_cas, env, variable) => {
    const anomalies = listerAnomaliesConfigMarches(env);
    expect(anomalies).toEqual([expect.stringContaining(variable)]);
    expect(anomalies.join(' ')).not.toContain('role-secret');
  });

  it('valeur invalide : la valeur par défaut reste appliquée à la lecture', () => {
    const config = lireConfigMarches({ MARCHES_DELAI_JOURS_CONTROLE: '0', MARCHES_TYPES: 'x-y' });
    expect(config.delaisJours.CONTROLE).toBe(15);
    expect(config.types).toEqual([]);
  });

  it('les anomalies bloquent le démarrage (env.validation)', () => {
    expect(listConfigIssues({ MARCHES_ALERTE_INTERVALLE_JOURS: '99' })).toEqual([
      expect.stringContaining('MARCHES_ALERTE_INTERVALLE_JOURS'),
    ]);
  });
});
