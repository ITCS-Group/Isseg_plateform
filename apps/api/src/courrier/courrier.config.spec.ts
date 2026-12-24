import { listConfigIssues } from '../config/env.validation';
import { lireConfigCourrier, listerAnomaliesConfigCourrier } from './courrier.config';

describe('Configuration des registres du courrier (C-01)', () => {
  it('valeurs par défaut : écriture SECRETARIAT_CENTRAL, lecture DIRECTEUR_GENERAL, sept rubriques', () => {
    expect(lireConfigCourrier({})).toEqual({
      rolesEcriture: ['SECRETARIAT_CENTRAL'],
      rolesLecture: ['DIRECTEUR_GENERAL'],
      rubriques: [
        'NOTE_SERVICE',
        'CIRCULAIRE',
        'ORDRE_MISSION',
        'ORDRE_SERVICE',
        'ATTESTATION',
        'CORRESPONDANCE',
        'AUTRE',
      ],
      diffusionPieceObligatoire: true,
    });
  });

  it('surcharge par variable, espaces et doublons retirés', () => {
    expect(
      lireConfigCourrier({
        COURRIER_ROLES_ECRITURE: ' SECRETARIAT_CENTRAL , SECRETARIAT_CENTRAL,ADMIN ',
        COURRIER_ROLES_LECTURE: 'DIRECTEUR_GENERAL,DGA_ETUDES',
        COURRIER_RUBRIQUES: 'DECISION,CIRCULAIRE',
      }),
    ).toEqual({
      rolesEcriture: ['SECRETARIAT_CENTRAL', 'ADMIN'],
      rolesLecture: ['DIRECTEUR_GENERAL', 'DGA_ETUDES'],
      rubriques: ['DECISION', 'CIRCULAIRE'],
      diffusionPieceObligatoire: true,
    });
    expect(lireConfigCourrier({ COURRIER_DIFFUSION_PIECE_OBLIGATOIRE: ' FALSE ' }).diffusionPieceObligatoire).toBe(
      false,
    );
  });

  it('variables absentes : aucune anomalie', () => {
    expect(listerAnomaliesConfigCourrier({})).toEqual([]);
  });

  it.each([
    ['liste vide', { COURRIER_ROLES_ECRITURE: ' , ' }, 'COURRIER_ROLES_ECRITURE'],
    ['variable vide', { COURRIER_ROLES_LECTURE: '' }, 'COURRIER_ROLES_LECTURE'],
    ['rubrique mal formée', { COURRIER_RUBRIQUES: 'note-secrete' }, 'COURRIER_RUBRIQUES'],
    [
      'booléen invalide',
      { COURRIER_DIFFUSION_PIECE_OBLIGATOIRE: 'note-secrete' },
      'COURRIER_DIFFUSION_PIECE_OBLIGATOIRE',
    ],
  ])('anomalie sans la valeur (%s)', (_cas, env, variable) => {
    const anomalies = listerAnomaliesConfigCourrier(env);
    expect(anomalies).toEqual([expect.stringContaining(variable)]);
    expect(anomalies.join(' ')).not.toContain('note-secrete');
  });

  it('les anomalies bloquent le démarrage (env.validation)', () => {
    expect(listConfigIssues({ COURRIER_RUBRIQUES: 'minuscules' })).toEqual([
      expect.stringContaining('COURRIER_RUBRIQUES'),
    ]);
  });
});
