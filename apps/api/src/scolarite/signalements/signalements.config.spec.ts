import {
  DEFAUTS_SIGNALEMENTS,
  listerAnomaliesConfigSignalements,
  lireConfigSignalements,
} from './signalements.config';

describe('signalements.config (S-09)', () => {
  it('défauts : Scolarité en instruction, six champs, service des examens, plafond de 5', () => {
    expect(lireConfigSignalements({})).toEqual({
      rolesInstruction: ['SCOLARITE'],
      rolesLecture: ['ADMIN', 'SCOLARITE'],
      champsEtatCivil: ['NOM', 'PRENOM', 'DATE_NAISSANCE', 'LIEU_NAISSANCE', 'SEXE', 'NATIONALITE'],
      destinataireEtatCivil: 'Service des examens',
      destinataireBourse: null,
      maxOuvertsEtudiant: 5,
    });
    expect(listerAnomaliesConfigSignalements({})).toEqual([]);
  });

  it('surcharges : listes dédoublonnées, destinataires nettoyés, plafond', () => {
    const config = lireConfigSignalements({
      SIGNALEMENT_ROLES_INSTRUCTION: ' SCOLARITE , SECRETARIAT_CENTRAL,SCOLARITE ',
      SIGNALEMENT_ETAT_CIVIL_CHAMPS: 'NOM,FILIATION',
      SIGNALEMENT_ETAT_CIVIL_DESTINATAIRE: '  Direction des examens  ',
      SIGNALEMENT_BOURSE_DESTINATAIRE: 'Service des bourses',
      SIGNALEMENT_MAX_OUVERTS_ETUDIANT: '10',
    });
    expect(config.rolesInstruction).toEqual(['SCOLARITE', 'SECRETARIAT_CENTRAL']);
    expect(config.champsEtatCivil).toEqual(['NOM', 'FILIATION']);
    expect(config.destinataireEtatCivil).toBe('Direction des examens');
    expect(config.destinataireBourse).toBe('Service des bourses');
    expect(config.maxOuvertsEtudiant).toBe(10);
    expect(config.rolesLecture).toEqual([...DEFAUTS_SIGNALEMENTS.rolesLecture]);
  });

  it('valeurs fautives : anomalies bloquantes sans citer la valeur', () => {
    const anomalies = listerAnomaliesConfigSignalements({
      SIGNALEMENT_ROLES_LECTURE: ' , ',
      SIGNALEMENT_ETAT_CIVIL_CHAMPS: 'nom',
      SIGNALEMENT_ETAT_CIVIL_DESTINATAIRE: '   ',
      SIGNALEMENT_BOURSE_DESTINATAIRE: 'x'.repeat(201),
      SIGNALEMENT_MAX_OUVERTS_ETUDIANT: '99',
    });
    expect(anomalies).toEqual([
      'SIGNALEMENT_ROLES_LECTURE : au moins une valeur attendue (liste séparée par des virgules)',
      'SIGNALEMENT_ETAT_CIVIL_CHAMPS : code invalide (majuscules, chiffres et « _ » uniquement)',
      'SIGNALEMENT_ETAT_CIVIL_DESTINATAIRE : texte de 1 à 200 caractères attendu',
      'SIGNALEMENT_BOURSE_DESTINATAIRE : texte de 1 à 200 caractères attendu',
      'SIGNALEMENT_MAX_OUVERTS_ETUDIANT : entier attendu entre 1 et 50',
    ]);
    expect(anomalies.join()).not.toMatch(/nom,|xxx|99/);
  });

  it('valeurs hors bornes ignorées par la lecture (défaut conservé)', () => {
    const config = lireConfigSignalements({
      SIGNALEMENT_MAX_OUVERTS_ETUDIANT: '0',
      SIGNALEMENT_ETAT_CIVIL_DESTINATAIRE: '',
    });
    expect(config.maxOuvertsEtudiant).toBe(5);
    expect(config.destinataireEtatCivil).toBe('Service des examens');
  });
});
