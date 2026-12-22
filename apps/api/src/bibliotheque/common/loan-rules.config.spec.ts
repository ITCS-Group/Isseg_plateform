import { TypeAbonne } from '@prisma/client';
import {
  DEFAULT_LOAN_RULES,
  knownLoanRuleEnvKeys,
  loanRuleEnvKey,
  readLoanRules,
} from './loan-rules.config';

describe('readLoanRules', () => {
  it('sans variable : valeurs identiques au comportement antérieur (valeurs de travail)', () => {
    const { rules, issues } = readLoanRules({});
    expect(issues).toEqual([]);
    expect(rules).toEqual({
      ETUDIANT_L1_L2: { dureePretJours: 14, limiteEmprunts: 3, renouvellementsMax: 1 },
      ETUDIANT_L3_M2: { dureePretJours: 21, limiteEmprunts: 5, renouvellementsMax: 1 },
      ENSEIGNANT: { dureePretJours: 30, limiteEmprunts: 10, renouvellementsMax: 2 },
      PERSONNEL_ADMIN: { dureePretJours: 14, limiteEmprunts: 3, renouvellementsMax: 1 },
    });
  });

  it('couvre chaque TypeAbonne (aucune catégorie oubliée)', () => {
    expect(Object.keys(DEFAULT_LOAN_RULES).sort()).toEqual(Object.values(TypeAbonne).sort());
    expect(knownLoanRuleEnvKeys()).toHaveLength(Object.values(TypeAbonne).length * 3);
  });

  it('nomme les variables BIBLIOTHEQUE_PRET_<TYPE>_<CHAMP>', () => {
    expect(loanRuleEnvKey(TypeAbonne.ENSEIGNANT, 'dureePretJours')).toBe(
      'BIBLIOTHEQUE_PRET_ENSEIGNANT_DUREE_JOURS',
    );
    expect(loanRuleEnvKey(TypeAbonne.ETUDIANT_L1_L2, 'limiteEmprunts')).toBe(
      'BIBLIOTHEQUE_PRET_ETUDIANT_L1_L2_EMPRUNTS_MAX',
    );
    expect(loanRuleEnvKey(TypeAbonne.PERSONNEL_ADMIN, 'renouvellementsMax')).toBe(
      'BIBLIOTHEQUE_PRET_PERSONNEL_ADMIN_RENOUVELLEMENTS_MAX',
    );
  });

  it('une valeur surchargée ne modifie que son champ, les autres gardent leur défaut', () => {
    const { rules, issues } = readLoanRules({
      BIBLIOTHEQUE_PRET_ENSEIGNANT_DUREE_JOURS: '45',
      BIBLIOTHEQUE_PRET_ETUDIANT_L1_L2_EMPRUNTS_MAX: ' 2 ',
      BIBLIOTHEQUE_PRET_PERSONNEL_ADMIN_RENOUVELLEMENTS_MAX: '0',
    });
    expect(issues).toEqual([]);
    expect(rules.ENSEIGNANT).toEqual({ dureePretJours: 45, limiteEmprunts: 10, renouvellementsMax: 2 });
    expect(rules.ETUDIANT_L1_L2).toEqual({ dureePretJours: 14, limiteEmprunts: 2, renouvellementsMax: 1 });
    expect(rules.PERSONNEL_ADMIN).toEqual({ dureePretJours: 14, limiteEmprunts: 3, renouvellementsMax: 0 });
    expect(rules.ETUDIANT_L3_M2).toEqual(DEFAULT_LOAN_RULES.ETUDIANT_L3_M2);
  });

  it('une variable vide ou composée d’espaces garde la valeur par défaut', () => {
    const { rules, issues } = readLoanRules({
      BIBLIOTHEQUE_PRET_ENSEIGNANT_DUREE_JOURS: '',
      BIBLIOTHEQUE_PRET_ENSEIGNANT_EMPRUNTS_MAX: '   ',
    });
    expect(issues).toEqual([]);
    expect(rules.ENSEIGNANT).toEqual(DEFAULT_LOAN_RULES.ENSEIGNANT);
  });

  it('ne modifie jamais les valeurs par défaut partagées', () => {
    readLoanRules({ BIBLIOTHEQUE_PRET_ENSEIGNANT_DUREE_JOURS: '45' });
    expect(DEFAULT_LOAN_RULES.ENSEIGNANT.dureePretJours).toBe(30);
  });

  it('accepte les bornes extrêmes', () => {
    const { rules, issues } = readLoanRules({
      BIBLIOTHEQUE_PRET_ENSEIGNANT_DUREE_JOURS: '365',
      BIBLIOTHEQUE_PRET_ENSEIGNANT_EMPRUNTS_MAX: '100',
      BIBLIOTHEQUE_PRET_ENSEIGNANT_RENOUVELLEMENTS_MAX: '10',
      BIBLIOTHEQUE_PRET_ETUDIANT_L1_L2_DUREE_JOURS: '1',
      BIBLIOTHEQUE_PRET_ETUDIANT_L1_L2_EMPRUNTS_MAX: '1',
    });
    expect(issues).toEqual([]);
    expect(rules.ENSEIGNANT).toEqual({ dureePretJours: 365, limiteEmprunts: 100, renouvellementsMax: 10 });
    expect(rules.ETUDIANT_L1_L2).toMatchObject({ dureePretJours: 1, limiteEmprunts: 1 });
  });

  it.each([
    ['BIBLIOTHEQUE_PRET_ENSEIGNANT_DUREE_JOURS', '0', 'entier attendu entre 1 et 365'],
    ['BIBLIOTHEQUE_PRET_ENSEIGNANT_DUREE_JOURS', '366', 'entier attendu entre 1 et 365'],
    ['BIBLIOTHEQUE_PRET_ENSEIGNANT_DUREE_JOURS', '14.5', 'entier attendu entre 1 et 365'],
    ['BIBLIOTHEQUE_PRET_ENSEIGNANT_DUREE_JOURS', '-3', 'entier attendu entre 1 et 365'],
    ['BIBLIOTHEQUE_PRET_ENSEIGNANT_DUREE_JOURS', '2 semaines', 'entier attendu entre 1 et 365'],
    ['BIBLIOTHEQUE_PRET_ENSEIGNANT_DUREE_JOURS', '1e2', 'entier attendu entre 1 et 365'],
    ['BIBLIOTHEQUE_PRET_ETUDIANT_L3_M2_EMPRUNTS_MAX', '0', 'entier attendu entre 1 et 100'],
    ['BIBLIOTHEQUE_PRET_ETUDIANT_L3_M2_EMPRUNTS_MAX', '101', 'entier attendu entre 1 et 100'],
    ['BIBLIOTHEQUE_PRET_PERSONNEL_ADMIN_RENOUVELLEMENTS_MAX', '11', 'entier attendu entre 0 et 10'],
    ['BIBLIOTHEQUE_PRET_PERSONNEL_ADMIN_RENOUVELLEMENTS_MAX', 'deux', 'entier attendu entre 0 et 10'],
  ])('refuse %s = %p', (key, value, attendu) => {
    const { rules, issues } = readLoanRules({ [key]: value });
    expect(issues).toEqual([`${key} : ${attendu}`]);
    // La valeur effective reste celle par défaut (le démarrage sera de toute façon refusé).
    expect(rules).toEqual(readLoanRules({}).rules);
  });

  it('signale une variable BIBLIOTHEQUE_PRET_* inconnue (faute de frappe)', () => {
    const { issues } = readLoanRules({
      BIBLIOTHEQUE_PRET_ENSEIGANT_DUREE_JOURS: '45',
      BIBLIOTHEQUE_PRET_ENSEIGNANT_DUREE: '45',
    });
    expect(issues).toHaveLength(2);
    expect(issues[0]).toMatch(/^BIBLIOTHEQUE_PRET_ENSEIGANT_DUREE_JOURS : variable inconnue/);
    expect(issues[1]).toMatch(/^BIBLIOTHEQUE_PRET_ENSEIGNANT_DUREE : variable inconnue/);
  });

  it('ignore les autres variables BIBLIOTHEQUE_* (ex. prêt à domicile)', () => {
    const { issues } = readLoanRules({ BIBLIOTHEQUE_EMPRUNT_DOMICILE_TYPES_AUTORISES: 'ENSEIGNANT' });
    expect(issues).toEqual([]);
  });

  it('liste toutes les anomalies, sans jamais reprendre la valeur saisie', () => {
    const { issues } = readLoanRules({
      BIBLIOTHEQUE_PRET_ENSEIGNANT_DUREE_JOURS: 'valeur-tres-particuliere',
      BIBLIOTHEQUE_PRET_ENSEIGNANT_EMPRUNTS_MAX: '999',
    });
    expect(issues).toHaveLength(2);
    expect(issues.join('\n')).not.toContain('valeur-tres-particuliere');
    expect(issues.join('\n')).not.toContain('999');
  });
});
