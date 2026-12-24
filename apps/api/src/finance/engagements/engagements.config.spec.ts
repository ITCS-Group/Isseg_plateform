import { listConfigIssues } from '../../config/env.validation';
import { lireConfigEngagements, listerAnomaliesConfigEngagements } from './engagements.config';

describe('Configuration des engagements de dépense (F-02)', () => {
  it('valeurs par défaut : DAF, contrôle financier, DG, agence comptable, pièce obligatoire', () => {
    expect(lireConfigEngagements({})).toEqual({
      rolesConstitution: ['DAF'],
      rolesControle: ['CONTROLEUR_FINANCIER'],
      rolesSignature: ['DIRECTEUR_GENERAL'],
      rolesPriseEnCharge: ['AGENT_COMPTABLE'],
      rolesTypesGestion: ['DAF', 'CONTROLEUR_FINANCIER'],
      pieceObligatoire: true,
      typeObligatoire: false,
    });
  });

  it('surcharge par variable, espaces et doublons retirés', () => {
    expect(
      lireConfigEngagements({
        ENGAGEMENT_ROLES_CONSTITUTION: ' DAF , DAF,COMPTABLE ',
        ENGAGEMENT_ROLES_SIGNATURE: 'DIRECTEUR_GENERAL,DGA_ETUDES',
        ENGAGEMENT_PIECE_OBLIGATOIRE: 'FALSE',
        ENGAGEMENT_TYPES_ROLES_GESTION: 'CONTROLEUR_FINANCIER',
        ENGAGEMENT_TYPE_OBLIGATOIRE: 'True',
      }),
    ).toMatchObject({
      rolesConstitution: ['DAF', 'COMPTABLE'],
      rolesSignature: ['DIRECTEUR_GENERAL', 'DGA_ETUDES'],
      rolesTypesGestion: ['CONTROLEUR_FINANCIER'],
      pieceObligatoire: false,
      typeObligatoire: true,
    });
  });

  it('variables absentes : aucune anomalie', () => {
    expect(listerAnomaliesConfigEngagements({})).toEqual([]);
  });

  it.each([
    ['liste vide', { ENGAGEMENT_ROLES_CONTROLE: ' , ' }, 'ENGAGEMENT_ROLES_CONTROLE'],
    ['variable vide', { ENGAGEMENT_ROLES_PRISE_EN_CHARGE: '' }, 'ENGAGEMENT_ROLES_PRISE_EN_CHARGE'],
    ['rôle mal formé', { ENGAGEMENT_ROLES_SIGNATURE: 'role-secret' }, 'ENGAGEMENT_ROLES_SIGNATURE'],
    ['booléen invalide', { ENGAGEMENT_PIECE_OBLIGATOIRE: 'role-secret' }, 'ENGAGEMENT_PIECE_OBLIGATOIRE'],
    [
      'type obligatoire invalide',
      { ENGAGEMENT_TYPE_OBLIGATOIRE: 'role-secret' },
      'ENGAGEMENT_TYPE_OBLIGATOIRE',
    ],
    ['gestion des types vide', { ENGAGEMENT_TYPES_ROLES_GESTION: ' ' }, 'ENGAGEMENT_TYPES_ROLES_GESTION'],
  ])('anomalie sans la valeur (%s)', (_cas, env, variable) => {
    const anomalies = listerAnomaliesConfigEngagements(env);
    expect(anomalies).toEqual([expect.stringContaining(variable)]);
    expect(anomalies.join(' ')).not.toContain('role-secret');
  });

  it('les anomalies bloquent le démarrage (env.validation)', () => {
    expect(listConfigIssues({ ENGAGEMENT_ROLES_CONSTITUTION: 'daf' })).toEqual([
      expect.stringContaining('ENGAGEMENT_ROLES_CONSTITUTION'),
    ]);
  });
});
