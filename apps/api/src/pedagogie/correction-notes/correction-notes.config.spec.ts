import { listConfigIssues } from '../../config/env.validation';
import { lireConfigCorrectionNotes, listerAnomaliesConfigCorrectionNotes } from './correction-notes.config';

describe('Configuration des rôles de correction des notes (N-06)', () => {
  it('valeurs par défaut : demande ENSEIGNANT et CHEF_SECTION, décision DIRECTEUR_GENERAL', () => {
    expect(lireConfigCorrectionNotes({})).toEqual({
      rolesDemande: ['ENSEIGNANT', 'CHEF_SECTION'],
      rolesDecision: ['DIRECTEUR_GENERAL'],
    });
  });

  it('surcharge par variable, espaces et doublons retirés', () => {
    expect(
      lireConfigCorrectionNotes({
        CORRECTION_NOTES_ROLES_DEMANDE: ' CHEF_SECTION , CHEF_SECTION,SECRETAIRE_DEPARTEMENT ',
        CORRECTION_NOTES_ROLES_DECISION: 'DIRECTEUR_GENERAL,DGA_ETUDES',
      }),
    ).toEqual({
      rolesDemande: ['CHEF_SECTION', 'SECRETAIRE_DEPARTEMENT'],
      rolesDecision: ['DIRECTEUR_GENERAL', 'DGA_ETUDES'],
    });
  });

  it('variable absente : aucune anomalie', () => {
    expect(listerAnomaliesConfigCorrectionNotes({})).toEqual([]);
  });

  it('variable vide ou mal formée : anomalie sans la valeur', () => {
    const anomalies = listerAnomaliesConfigCorrectionNotes({
      CORRECTION_NOTES_ROLES_DEMANDE: ' , ',
      CORRECTION_NOTES_ROLES_DECISION: 'directeur-secret',
    });
    expect(anomalies).toHaveLength(2);
    expect(anomalies[0]).toContain('CORRECTION_NOTES_ROLES_DEMANDE');
    expect(anomalies[1]).toContain('CORRECTION_NOTES_ROLES_DECISION');
    expect(anomalies.join(' ')).not.toContain('directeur-secret');
  });

  it('les anomalies bloquent le démarrage (env.validation)', () => {
    expect(listConfigIssues({ CORRECTION_NOTES_ROLES_DECISION: '' })).toEqual([
      expect.stringContaining('CORRECTION_NOTES_ROLES_DECISION'),
    ]);
  });
});
