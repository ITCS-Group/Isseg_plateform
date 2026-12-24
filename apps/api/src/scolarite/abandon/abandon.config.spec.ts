import { listConfigIssues } from '../../config/env.validation';
import { lireConfigAbandon, listerAnomaliesConfigAbandon } from './abandon.config';

describe('Configuration de la reprise après abandon (S-07)', () => {
  it('valeurs par défaut : Secrétariat central et Scolarité, demande par l’étudiant autorisée', () => {
    expect(lireConfigAbandon({})).toEqual({
      rolesDemandeReprise: ['SECRETARIAT_CENTRAL', 'SCOLARITE'],
      demandeParEtudiant: true,
    });
  });

  it('surcharge par variable, espaces et doublons retirés', () => {
    expect(
      lireConfigAbandon({
        ABANDON_REPRISE_ROLES_DEMANDE: ' SECRETARIAT_CENTRAL , SECRETARIAT_CENTRAL ',
        ABANDON_REPRISE_PAR_ETUDIANT: ' FALSE ',
      }),
    ).toEqual({ rolesDemandeReprise: ['SECRETARIAT_CENTRAL'], demandeParEtudiant: false });
  });

  it('variables absentes : aucune anomalie', () => {
    expect(listerAnomaliesConfigAbandon({})).toEqual([]);
  });

  it.each([
    ['liste vide', { ABANDON_REPRISE_ROLES_DEMANDE: ' , ' }, 'ABANDON_REPRISE_ROLES_DEMANDE'],
    ['rôle mal formé', { ABANDON_REPRISE_ROLES_DEMANDE: 'role-secret' }, 'ABANDON_REPRISE_ROLES_DEMANDE'],
    ['booléen invalide', { ABANDON_REPRISE_PAR_ETUDIANT: 'role-secret' }, 'ABANDON_REPRISE_PAR_ETUDIANT'],
  ])('anomalie sans la valeur (%s)', (_cas, env, variable) => {
    const anomalies = listerAnomaliesConfigAbandon(env);
    expect(anomalies).toEqual([expect.stringContaining(variable)]);
    expect(anomalies.join(' ')).not.toContain('role-secret');
  });

  it('les anomalies bloquent le démarrage (env.validation)', () => {
    expect(listConfigIssues({ ABANDON_REPRISE_PAR_ETUDIANT: 'peut-etre' })).toEqual([
      expect.stringContaining('ABANDON_REPRISE_PAR_ETUDIANT'),
    ]);
  });
});
