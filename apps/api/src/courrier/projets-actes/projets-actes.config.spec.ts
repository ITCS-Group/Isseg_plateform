import {
  DEFAUTS_PROJETS_ACTES,
  lireConfigProjetsActes,
  listerAnomaliesConfigProjetsActes,
} from './projets-actes.config';

describe('configuration des projets d’actes (C-03)', () => {
  it('valeurs par défaut sans variable', () => {
    expect(lireConfigProjetsActes({})).toEqual({
      rolesRedaction: [...DEFAUTS_PROJETS_ACTES.rolesRedaction],
      rolesSignature: [...DEFAUTS_PROJETS_ACTES.rolesSignature],
    });
    expect(listerAnomaliesConfigProjetsActes({})).toEqual([]);
  });

  it('listes surchargées, espaces et doublons retirés', () => {
    const config = lireConfigProjetsActes({
      PROJETS_ACTES_ROLES_REDACTION: ' SECRETARIAT_CENTRAL , SECRETAIRE_DG,SECRETAIRE_DG ',
      PROJETS_ACTES_ROLES_SIGNATURE: 'DIRECTEUR_GENERAL,DGA_ETUDES',
    });
    expect(config.rolesRedaction).toEqual(['SECRETARIAT_CENTRAL', 'SECRETAIRE_DG']);
    expect(config.rolesSignature).toEqual(['DIRECTEUR_GENERAL', 'DGA_ETUDES']);
  });

  it('anomalies : liste vide ou rôle mal formé, sans citer la valeur', () => {
    const anomalies = listerAnomaliesConfigProjetsActes({
      PROJETS_ACTES_ROLES_REDACTION: ' , ',
      PROJETS_ACTES_ROLES_SIGNATURE: 'directeur',
    });
    expect(anomalies).toHaveLength(2);
    expect(anomalies[0]).toMatch(/^PROJETS_ACTES_ROLES_REDACTION : au moins un rôle/);
    expect(anomalies[1]).toMatch(/^PROJETS_ACTES_ROLES_SIGNATURE : rôle invalide/);
    expect(anomalies.join(' ')).not.toContain('directeur');
  });
});
