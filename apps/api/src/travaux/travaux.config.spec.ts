import { listConfigIssues } from '../config/env.validation';
import { lireConfigTravaux, listerAnomaliesConfigTravaux } from './travaux.config';

describe('Configuration des demandes de travaux (MB-01)', () => {
  it('valeurs par défaut : CHARGE_TRAVAUX traite, DAF valide tous les devis, pièces exigées', () => {
    expect(lireConfigTravaux({})).toEqual({
      rolesTraitement: ['CHARGE_TRAVAUX'],
      rolesValidation: ['DAF'],
      rolesLecture: ['DIRECTEUR_GENERAL'],
      seuilDispenseValidation: null,
      cloturePiecesObligatoires: true,
    });
  });

  it('surcharge par variable, espaces et doublons retirés', () => {
    expect(
      lireConfigTravaux({
        TRAVAUX_ROLES_TRAITEMENT: ' CHARGE_TRAVAUX , CHARGE_TRAVAUX ',
        TRAVAUX_ROLES_VALIDATION: 'DAF,CONTROLEUR_FINANCIER',
        TRAVAUX_ROLES_LECTURE: 'DIRECTEUR_GENERAL,ADMIN',
        TRAVAUX_SEUIL_DISPENSE_VALIDATION: ' 500000.50 ',
        TRAVAUX_CLOTURE_PIECES_OBLIGATOIRES: 'FALSE',
      }),
    ).toEqual({
      rolesTraitement: ['CHARGE_TRAVAUX'],
      rolesValidation: ['DAF', 'CONTROLEUR_FINANCIER'],
      rolesLecture: ['DIRECTEUR_GENERAL', 'ADMIN'],
      seuilDispenseValidation: '500000.50',
      cloturePiecesObligatoires: false,
    });
  });

  it('variables absentes : aucune anomalie', () => {
    expect(listerAnomaliesConfigTravaux({})).toEqual([]);
  });

  it.each([
    ['liste vide', { TRAVAUX_ROLES_VALIDATION: ' , ' }, 'TRAVAUX_ROLES_VALIDATION'],
    ['rôle mal formé', { TRAVAUX_ROLES_TRAITEMENT: 'chef-secret' }, 'TRAVAUX_ROLES_TRAITEMENT'],
    ['seuil vide', { TRAVAUX_SEUIL_DISPENSE_VALIDATION: '' }, 'TRAVAUX_SEUIL_DISPENSE_VALIDATION'],
    ['seuil nul', { TRAVAUX_SEUIL_DISPENSE_VALIDATION: '0' }, 'TRAVAUX_SEUIL_DISPENSE_VALIDATION'],
    ['seuil à virgule', { TRAVAUX_SEUIL_DISPENSE_VALIDATION: '12,5' }, 'TRAVAUX_SEUIL_DISPENSE_VALIDATION'],
    [
      'booléen invalide',
      { TRAVAUX_CLOTURE_PIECES_OBLIGATOIRES: 'oui' },
      'TRAVAUX_CLOTURE_PIECES_OBLIGATOIRES',
    ],
  ])('anomalie sans la valeur (%s)', (_cas, env, variable) => {
    const anomalies = listerAnomaliesConfigTravaux(env);
    expect(anomalies).toEqual([expect.stringContaining(variable)]);
    expect(anomalies.join(' ')).not.toContain('chef-secret');
  });

  it('les anomalies bloquent le démarrage (env.validation)', () => {
    expect(listConfigIssues({ TRAVAUX_SEUIL_DISPENSE_VALIDATION: 'beaucoup' })).toEqual([
      expect.stringContaining('TRAVAUX_SEUIL_DISPENSE_VALIDATION'),
    ]);
  });
});
