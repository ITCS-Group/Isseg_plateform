import { listConfigIssues } from '../../config/env.validation';
import { lireConfigDiffusions, listerAnomaliesConfigDiffusions } from './diffusions.config';

describe('Configuration des diffusions ciblées (B-07)', () => {
  it('valeurs par défaut : cinq rôles émetteurs, plafond 5000', () => {
    expect(lireConfigDiffusions({})).toEqual({
      rolesEmetteurs: ['ADMIN', 'DIRECTEUR_GENERAL', 'DGA_ETUDES', 'SECRETARIAT_CENTRAL', 'SCOLARITE'],
      destinatairesMax: 5000,
    });
  });

  it('surcharge par variable, espaces et doublons retirés', () => {
    expect(
      lireConfigDiffusions({
        DIFFUSION_ROLES_EMETTEURS: ' SECRETARIAT_CENTRAL , SECRETARIAT_CENTRAL,DAF ',
        DIFFUSION_DESTINATAIRES_MAX: ' 120 ',
      }),
    ).toEqual({ rolesEmetteurs: ['SECRETARIAT_CENTRAL', 'DAF'], destinatairesMax: 120 });
  });

  it('variables absentes : aucune anomalie', () => {
    expect(listerAnomaliesConfigDiffusions({})).toEqual([]);
  });

  it.each([
    ['liste vide', { DIFFUSION_ROLES_EMETTEURS: ' , ' }, 'DIFFUSION_ROLES_EMETTEURS'],
    ['variable vide', { DIFFUSION_ROLES_EMETTEURS: '' }, 'DIFFUSION_ROLES_EMETTEURS'],
    ['rôle mal formé', { DIFFUSION_ROLES_EMETTEURS: 'role-secret' }, 'DIFFUSION_ROLES_EMETTEURS'],
    ['plafond nul', { DIFFUSION_DESTINATAIRES_MAX: '0' }, 'DIFFUSION_DESTINATAIRES_MAX'],
    ['plafond trop grand', { DIFFUSION_DESTINATAIRES_MAX: '50001' }, 'DIFFUSION_DESTINATAIRES_MAX'],
    ['plafond décimal', { DIFFUSION_DESTINATAIRES_MAX: '12.5' }, 'DIFFUSION_DESTINATAIRES_MAX'],
  ])('anomalie sans la valeur (%s)', (_cas, env, variable) => {
    const anomalies = listerAnomaliesConfigDiffusions(env);
    expect(anomalies).toEqual([expect.stringContaining(variable)]);
    expect(anomalies.join(' ')).not.toContain('role-secret');
  });

  it('les anomalies bloquent le démarrage (env.validation)', () => {
    expect(listConfigIssues({ DIFFUSION_DESTINATAIRES_MAX: 'beaucoup' })).toEqual([
      expect.stringContaining('DIFFUSION_DESTINATAIRES_MAX'),
    ]);
  });
});
