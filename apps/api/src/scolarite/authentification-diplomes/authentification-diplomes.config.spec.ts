import {
  lireConfigAuthentificationDiplomes,
  listerAnomaliesConfigAuthentificationDiplomes,
} from './authentification-diplomes.config';

describe('authentification-diplomes.config (S-08)', () => {
  it('défauts', () => {
    expect(lireConfigAuthentificationDiplomes({})).toEqual({
      rolesInstruction: ['SCOLARITE'],
      rolesLecture: ['SCOLARITE', 'DIRECTEUR_GENERAL'],
    });
    expect(listerAnomaliesConfigAuthentificationDiplomes({})).toEqual([]);
  });

  it('surcharge dédoublonnée ; valeur fautive : défaut conservé et anomalie sans la valeur', () => {
    expect(
      lireConfigAuthentificationDiplomes({
        AUTHENTIFICATION_DIPLOMES_ROLES_INSTRUCTION: ' SCOLARITE,SECRETARIAT_CENTRAL,SCOLARITE ',
      }).rolesInstruction,
    ).toEqual(['SCOLARITE', 'SECRETARIAT_CENTRAL']);
    const env = {
      AUTHENTIFICATION_DIPLOMES_ROLES_INSTRUCTION: ' , ',
      AUTHENTIFICATION_DIPLOMES_ROLES_LECTURE: 'scolarite',
    };
    expect(lireConfigAuthentificationDiplomes(env)).toEqual(lireConfigAuthentificationDiplomes({}));
    const anomalies = listerAnomaliesConfigAuthentificationDiplomes(env);
    expect(anomalies).toEqual([
      'AUTHENTIFICATION_DIPLOMES_ROLES_INSTRUCTION : au moins un rôle attendu (liste séparée par des virgules)',
      'AUTHENTIFICATION_DIPLOMES_ROLES_LECTURE : code invalide (majuscules, chiffres et « _ » uniquement)',
    ]);
    expect(anomalies.join()).not.toContain('scolarite');
  });
});
