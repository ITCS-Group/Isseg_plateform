import { TypeAbonne } from '@prisma/client';

/**
 * Règles de prêt de la Bibliothèque, par catégorie d'abonné (`TypeAbonne`).
 *
 * Statut des valeurs : aucune durée, aucun plafond ni aucun nombre de
 * renouvellements ne figure dans les entretiens. Les valeurs par défaut
 * ci-dessous (tableau de `agent-bibliotheque.md` § 3.1) sont des **valeurs de
 * travail à confirmer avec la Bibliothèque**, pas des règles de l'ISSEG. Selon
 * `docs/REGLES_IMPLEMENTATION.md` § 2.1, elles relèvent donc de la
 * configuration : chacune peut être surchargée par une variable
 * d'environnement, sans modification de code.
 *
 * Forme retenue : une variable par valeur, nommée
 * `BIBLIOTHEQUE_PRET_<TYPE_ABONNE>_<CHAMP>` (ex.
 * `BIBLIOTHEQUE_PRET_ENSEIGNANT_DUREE_JOURS=30`). Une variable absente ou vide
 * garde la valeur par défaut. Toute valeur invalide, ou toute variable
 * `BIBLIOTHEQUE_PRET_*` inconnue (faute de frappe), bloque le démarrage dans
 * tous les environnements (voir `config/env.validation.ts`).
 */
export interface LoanRule {
  /** Durée d'un prêt, en jours. */
  dureePretJours: number;
  /** Nombre maximal d'emprunts simultanés. */
  limiteEmprunts: number;
  /** Nombre de renouvellements accordés à chaque prêt (0 = non renouvelable). */
  renouvellementsMax: number;
}

export type LoanRules = Record<TypeAbonne, LoanRule>;

/** Valeurs de travail (à confirmer avec la Bibliothèque), appliquées sans configuration. */
export const DEFAULT_LOAN_RULES: Readonly<LoanRules> = Object.freeze({
  [TypeAbonne.ETUDIANT_L1_L2]: Object.freeze({ dureePretJours: 14, limiteEmprunts: 3, renouvellementsMax: 1 }),
  [TypeAbonne.ETUDIANT_L3_M2]: Object.freeze({ dureePretJours: 21, limiteEmprunts: 5, renouvellementsMax: 1 }),
  [TypeAbonne.ENSEIGNANT]: Object.freeze({ dureePretJours: 30, limiteEmprunts: 10, renouvellementsMax: 2 }),
  [TypeAbonne.PERSONNEL_ADMIN]: Object.freeze({ dureePretJours: 14, limiteEmprunts: 3, renouvellementsMax: 1 }),
});

/** Préfixe commun à toutes les variables de règles de prêt. */
export const LOAN_RULE_ENV_PREFIX = 'BIBLIOTHEQUE_PRET_';

interface LoanRuleField {
  /** Suffixe de la variable d'environnement. */
  suffix: string;
  min: number;
  max: number;
}

/**
 * Suffixe et bornes acceptées pour chaque champ. Les bornes écartent les
 * erreurs de saisie manifestes (0 jour, 1 000 ouvrages…) sans préjuger de la
 * décision de la Bibliothèque ; seul le nombre de renouvellements peut valoir
 * 0 (prêt non renouvelable).
 */
export const LOAN_RULE_FIELDS: Readonly<Record<keyof LoanRule, LoanRuleField>> = Object.freeze({
  dureePretJours: { suffix: 'DUREE_JOURS', min: 1, max: 365 },
  limiteEmprunts: { suffix: 'EMPRUNTS_MAX', min: 1, max: 100 },
  renouvellementsMax: { suffix: 'RENOUVELLEMENTS_MAX', min: 0, max: 10 },
});

const TYPES_ABONNE = Object.values(TypeAbonne);
const FIELD_KEYS = Object.keys(LOAN_RULE_FIELDS) as (keyof LoanRule)[];

/** Nom de la variable d'environnement d'un champ, ex. `BIBLIOTHEQUE_PRET_ENSEIGNANT_DUREE_JOURS`. */
export function loanRuleEnvKey(type: TypeAbonne, field: keyof LoanRule): string {
  return `${LOAN_RULE_ENV_PREFIX}${type}_${LOAN_RULE_FIELDS[field].suffix}`;
}

/** Les 12 noms de variables reconnus (4 types d'abonné × 3 champs). */
export function knownLoanRuleEnvKeys(): string[] {
  return TYPES_ABONNE.flatMap((type) => FIELD_KEYS.map((field) => loanRuleEnvKey(type, field)));
}

function readRaw(env: Record<string, unknown>, key: string): string {
  const value = env[key];
  if (typeof value === 'number') return String(value);
  return typeof value === 'string' ? value.trim() : '';
}

/**
 * Lit les règles de prêt depuis l'environnement. Renvoie les règles
 * effectives (valeur par défaut pour toute variable absente, vide ou
 * invalide) et la liste des anomalies — une entrée par variable en défaut,
 * sans jamais reprendre sa valeur.
 */
export function readLoanRules(env: Record<string, unknown>): { rules: LoanRules; issues: string[] } {
  const issues: string[] = [];
  const known = new Set(knownLoanRuleEnvKeys());

  for (const key of Object.keys(env)) {
    if (key.startsWith(LOAN_RULE_ENV_PREFIX) && !known.has(key)) {
      issues.push(
        `${key} : variable inconnue (format attendu : ${LOAN_RULE_ENV_PREFIX}<TYPE_ABONNE>_DUREE_JOURS, _EMPRUNTS_MAX ou _RENOUVELLEMENTS_MAX)`,
      );
    }
  }

  const rules = {} as LoanRules;
  for (const type of TYPES_ABONNE) {
    const rule: LoanRule = { ...DEFAULT_LOAN_RULES[type] };
    for (const field of FIELD_KEYS) {
      const key = loanRuleEnvKey(type, field);
      const raw = readRaw(env, key);
      if (raw === '') continue;

      const { min, max } = LOAN_RULE_FIELDS[field];
      const value = /^\d+$/.test(raw) ? Number(raw) : NaN;
      if (!Number.isSafeInteger(value) || value < min || value > max) {
        issues.push(`${key} : entier attendu entre ${min} et ${max}`);
        continue;
      }
      rule[field] = value;
    }
    rules[type] = rule;
  }

  return { rules, issues };
}
