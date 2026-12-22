import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TypeAbonne } from '@prisma/client';
import type { LoanRule, LoanRules } from './loan-rules.config';

/** Clé de `configuration.ts` portant les règles de prêt. */
export const LOAN_RULES_CONFIG_KEY = 'bibliotheque.reglesPret';

/**
 * Accès aux règles de prêt effectives (valeurs par défaut éventuellement
 * surchargées par l'environnement — voir `loan-rules.config.ts`). Les règles
 * sont lues une fois à la construction : la configuration est figée au
 * démarrage et déjà validée par `validateEnv`.
 */
@Injectable()
export class LoanRulesService {
  private readonly rules: LoanRules;

  constructor(config: ConfigService) {
    const rules = config.get<LoanRules>(LOAN_RULES_CONFIG_KEY);
    if (!rules) {
      throw new Error(
        `Configuration « ${LOAN_RULES_CONFIG_KEY} » absente : vérifier que configuration.ts est chargé par ConfigModule.`,
      );
    }
    this.rules = rules;
  }

  /** Règle applicable à une catégorie d'abonné. */
  ruleFor(type: TypeAbonne): LoanRule {
    return this.rules[type];
  }
}
