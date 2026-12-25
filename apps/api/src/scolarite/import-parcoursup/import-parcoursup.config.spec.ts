import {
  lireConfigImportParcoursup,
  listerAnomaliesConfigImportParcoursup,
  normaliserTexte,
} from './import-parcoursup.config';

describe('Configuration de l’import Parcoursup (S-02)', () => {
  it('valeurs par défaut, sans anomalie', () => {
    expect(lireConfigImportParcoursup({})).toMatchObject({
      colonnes: { ine: ['INE', 'Identifiant national étudiant', 'Numéro INE'] },
      lignesMax: 5000,
      tailleMaxOctets: 2048 * 1024,
      tailleLot: 50,
    });
    expect(listerAnomaliesConfigImportParcoursup({})).toEqual([]);
  });

  it('en-têtes et bornes surchargés', () => {
    const env = {
      PARCOURSUP_COLONNE_INE: ' Code national | N° candidat ',
      PARCOURSUP_IMPORT_LIGNES_MAX: '200',
      PARCOURSUP_IMPORT_TAILLE_MAX_KO: 10,
      PARCOURSUP_IMPORT_LOT: '5',
    };
    expect(lireConfigImportParcoursup(env)).toMatchObject({
      colonnes: { ine: ['Code national', 'N° candidat'], nom: ['Nom', 'Nom de famille'] },
      lignesMax: 200,
      tailleMaxOctets: 10_240,
      tailleLot: 5,
    });
    expect(listerAnomaliesConfigImportParcoursup(env)).toEqual([]);
  });

  it('anomalies nommées sans citer la valeur', () => {
    const anomalies = listerAnomaliesConfigImportParcoursup({
      PARCOURSUP_COLONNE_NOM: ' | ',
      PARCOURSUP_COLONNE_PRENOM: 'NOM',
      PARCOURSUP_IMPORT_LIGNES_MAX: '20001',
      PARCOURSUP_IMPORT_LOT: 'secret-42',
    });
    expect(anomalies).toHaveLength(4);
    expect(anomalies.join('\n')).toMatch(/PARCOURSUP_COLONNE_NOM : au moins un en-tête/);
    expect(anomalies.join('\n')).toMatch(/PARCOURSUP_COLONNE_PRENOM : .*PARCOURSUP_COLONNE_NOM/);
    expect(anomalies.join('\n')).not.toMatch(/secret-42|20001/);
  });

  it('normalisation des en-têtes', () => {
    expect(normaliserTexte(' Prénom(s) ')).toBe('prenoms');
    expect(normaliserTexte('E-MAIL')).toBe('email');
  });
});
