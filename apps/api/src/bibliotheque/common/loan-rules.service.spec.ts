import { ConfigService } from '@nestjs/config';
import { TypeAbonne } from '@prisma/client';
import configuration from '../../config/configuration';
import { DEFAULT_LOAN_RULES, knownLoanRuleEnvKeys } from './loan-rules.config';
import { LoanRulesService } from './loan-rules.service';

describe('LoanRulesService', () => {
  // Isole les tests des variables BIBLIOTHEQUE_PRET_* éventuellement
  // présentes dans l'environnement du poste, puis les restaure.
  const valeursInitiales = new Map(knownLoanRuleEnvKeys().map((key) => [key, process.env[key]]));

  function viderVariables() {
    for (const key of valeursInitiales.keys()) delete process.env[key];
  }

  beforeEach(viderVariables);

  afterAll(() => {
    viderVariables();
    for (const [key, value] of valeursInitiales) {
      if (value !== undefined) process.env[key] = value;
    }
  });

  it('avec configuration.ts sans variable : règles par défaut', () => {
    const service = new LoanRulesService(new ConfigService(configuration()));
    for (const type of Object.values(TypeAbonne)) {
      expect(service.ruleFor(type)).toEqual(DEFAULT_LOAN_RULES[type]);
    }
  });

  it('avec configuration.ts et des variables définies : règles surchargées', () => {
    process.env.BIBLIOTHEQUE_PRET_ENSEIGNANT_DUREE_JOURS = '60';
    process.env.BIBLIOTHEQUE_PRET_ETUDIANT_L3_M2_RENOUVELLEMENTS_MAX = '0';
    const service = new LoanRulesService(new ConfigService(configuration()));

    expect(service.ruleFor(TypeAbonne.ENSEIGNANT)).toEqual({
      dureePretJours: 60,
      limiteEmprunts: 10,
      renouvellementsMax: 2,
    });
    expect(service.ruleFor(TypeAbonne.ETUDIANT_L3_M2).renouvellementsMax).toBe(0);
    expect(service.ruleFor(TypeAbonne.PERSONNEL_ADMIN)).toEqual(DEFAULT_LOAN_RULES.PERSONNEL_ADMIN);
  });

  it('refuse de se construire si la configuration des règles est absente', () => {
    expect(() => new LoanRulesService(new ConfigService({}))).toThrow(
      'Configuration « bibliotheque.reglesPret » absente',
    );
  });
});
