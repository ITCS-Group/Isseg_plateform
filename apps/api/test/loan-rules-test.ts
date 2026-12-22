import { ConfigService } from '@nestjs/config';
import { readLoanRules } from '../src/bibliotheque/common/loan-rules.config';
import { LoanRulesService } from '../src/bibliotheque/common/loan-rules.service';

/**
 * Construit un `LoanRulesService` pour les tests, à partir de variables
 * d'environnement simulées (`BIBLIOTHEQUE_PRET_*`). Sans argument : valeurs
 * par défaut, identiques au comportement sans configuration.
 */
export function makeLoanRulesService(env: Record<string, string> = {}): LoanRulesService {
  const { rules, issues } = readLoanRules(env);
  if (issues.length > 0) {
    throw new Error(`Configuration de test invalide : ${issues.join(' ; ')}`);
  }
  // Même forme que configuration.ts : bibliotheque.reglesPret.
  return new LoanRulesService(new ConfigService({ bibliotheque: { reglesPret: rules } }));
}
