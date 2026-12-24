import { listConfigIssues } from '../config/env.validation';
import { lireConfigCircuits, listerAnomaliesConfigCircuits } from './circuits.config';
import { CIRCUIT_REPRISE_COURS } from './circuits.definitions';

describe('Configuration des circuits paramétrables (C-04)', () => {
  it('valeurs par défaut : suivi SECRETARIAT_CENTRAL et DGA_ETUDES, relance tous les 2 jours, reprise en 6 étapes', () => {
    const config = lireConfigCircuits({});
    expect(config.rolesSuivi).toEqual(['SECRETARIAT_CENTRAL', 'DGA_ETUDES']);
    expect(config.relanceIntervalleJours).toBe(2);
    const reprise = config.circuits.REPRISE_COURS;
    expect(reprise.etapes.map((e) => e.code)).toEqual([
      'ENREGISTREMENT',
      'AVIS_SECTION',
      'AVIS_DEPARTEMENT',
      'DECISION',
      'TRANSMISSION',
      'EXECUTION',
    ]);
    expect(reprise.etapes.find((e) => e.code === 'DECISION')).toEqual({
      code: 'DECISION',
      libelle: 'Décision de la DGA Études',
      nature: 'DECISION',
      roles: ['DGA_ETUDES'],
      delaiJours: 7,
    });
  });

  it('surcharges : décideur DG (S-07), délai, ordre et présence des étapes', () => {
    const config = lireConfigCircuits({
      CIRCUITS_ROLES_SUIVI: 'SECRETARIAT_CENTRAL',
      CIRCUITS_RELANCE_INTERVALLE_JOURS: '5',
      CIRCUIT_REPRISE_COURS_ETAPES: 'ENREGISTREMENT, DECISION ,EXECUTION',
      CIRCUIT_REPRISE_COURS_ROLES_DECISION: 'DIRECTEUR_GENERAL',
      CIRCUIT_REPRISE_COURS_DELAI_JOURS_DECISION: '10',
    });
    expect(config.rolesSuivi).toEqual(['SECRETARIAT_CENTRAL']);
    expect(config.relanceIntervalleJours).toBe(5);
    expect(config.circuits.REPRISE_COURS.etapes).toEqual([
      expect.objectContaining({ code: 'ENREGISTREMENT', roles: ['SECRETARIAT_CENTRAL'], delaiJours: 2 }),
      expect.objectContaining({ code: 'DECISION', roles: ['DIRECTEUR_GENERAL'], delaiJours: 10 }),
      expect.objectContaining({ code: 'EXECUTION', roles: ['SCOLARITE'], delaiJours: 5 }),
    ]);
    // La définition du code n'est jamais modifiée.
    expect(CIRCUIT_REPRISE_COURS.etapes[3].roles).toEqual(['DGA_ETUDES']);
  });

  it('variables absentes : aucune anomalie', () => {
    expect(listerAnomaliesConfigCircuits({})).toEqual([]);
  });

  it.each([
    ['rôles de suivi vides', { CIRCUITS_ROLES_SUIVI: ' , ' }, 'CIRCUITS_ROLES_SUIVI'],
    [
      'intervalle hors bornes',
      { CIRCUITS_RELANCE_INTERVALLE_JOURS: '31' },
      'CIRCUITS_RELANCE_INTERVALLE_JOURS',
    ],
    [
      'étape inconnue',
      { CIRCUIT_REPRISE_COURS_ETAPES: 'ENREGISTREMENT,SECRET_X' },
      'CIRCUIT_REPRISE_COURS_ETAPES',
    ],
    [
      'rôle mal formé',
      { CIRCUIT_REPRISE_COURS_ROLES_DECISION: 'dga-secret' },
      'CIRCUIT_REPRISE_COURS_ROLES_DECISION',
    ],
    [
      'délai nul',
      { CIRCUIT_REPRISE_COURS_DELAI_JOURS_AVIS_SECTION: '0' },
      'CIRCUIT_REPRISE_COURS_DELAI_JOURS_AVIS_SECTION',
    ],
  ])('anomalie sans la valeur (%s)', (_cas, env, variable) => {
    const anomalies = listerAnomaliesConfigCircuits(env);
    expect(anomalies).toEqual([expect.stringContaining(variable)]);
    expect(anomalies.join(' ')).not.toMatch(/SECRET_X|dga-secret/);
  });

  it('les anomalies bloquent le démarrage (env.validation)', () => {
    expect(listConfigIssues({ CIRCUIT_REPRISE_COURS_DELAI_JOURS_DECISION: 'une semaine' })).toEqual([
      expect.stringContaining('CIRCUIT_REPRISE_COURS_DELAI_JOURS_DECISION'),
    ]);
  });
});
