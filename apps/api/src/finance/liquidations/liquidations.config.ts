/**
 * Liquidation et mandats (chantier F-04).
 *
 * Source : plan § 6 (F-04) et entretien Groupe 1 (Finances) — « liquidation »
 * et « suivi des mandats par l'Agence Comptable » ; REGLES § 6.3 : séparation
 * des rôles, aucun paiement rejoué automatiquement.
 *
 * HYPOTHÈSES DE PREMIÈRE VERSION, surchargeables sans modifier le code (listes
 * de rôles séparées par des virgules) :
 * - `LIQUIDATION_ROLES_CREATION` (défaut DAF) : établissement du bon de
 *   liquidation depuis un engagement pris en charge. Ces comptes sont aussi
 *   notifiés du paiement et de l'annulation d'un mandat ;
 * - `LIQUIDATION_ROLES_MANDAT` (défaut AGENT_COMPTABLE) : suivi du mandat
 *   (prêt à payer, payé, annulé) par l'agence comptable ;
 * - `LIQUIDATION_ROLES_LECTURE` (défaut DAF, CONTROLEUR_FINANCIER, ADMIN) :
 *   consultation, en plus des deux listes précédentes.
 *
 * Même organisation que les autres configurations : `lireConfigLiquidations`
 * (`config/configuration.ts`), `listerAnomaliesConfigLiquidations`
 * (`config/env.validation.ts`), sans jamais citer une valeur.
 */

export interface ConfigLiquidations {
  rolesCreation: string[];
  rolesMandat: string[];
  rolesLecture: string[];
}

export const CONFIG_LIQUIDATIONS = Symbol('CONFIG_LIQUIDATIONS');

const VARIABLES: Record<keyof ConfigLiquidations, string> = {
  rolesCreation: 'LIQUIDATION_ROLES_CREATION',
  rolesMandat: 'LIQUIDATION_ROLES_MANDAT',
  rolesLecture: 'LIQUIDATION_ROLES_LECTURE',
};

export const DEFAUTS_LIQUIDATIONS: Readonly<Record<keyof ConfigLiquidations, readonly string[]>> =
  Object.freeze({
    rolesCreation: ['DAF'],
    rolesMandat: ['AGENT_COMPTABLE'],
    rolesLecture: ['DAF', 'CONTROLEUR_FINANCIER', 'ADMIN'],
  });

const FORME_ROLE = /^[A-Z][A-Z0-9_]*$/;

function lire(env: Record<string, unknown>, cle: string): string | null {
  const valeur = env[cle];
  return typeof valeur === 'string' ? valeur.trim() : null;
}

function decouper(valeur: string): string[] {
  return [
    ...new Set(
      valeur
        .split(',')
        .map((role) => role.trim())
        .filter(Boolean),
    ),
  ];
}

export function lireConfigLiquidations(env: Record<string, unknown>): ConfigLiquidations {
  const liste = (champ: keyof ConfigLiquidations): string[] => {
    const valeur = lire(env, VARIABLES[champ]);
    const roles = valeur !== null ? decouper(valeur) : [];
    return roles.length > 0 ? roles : [...DEFAUTS_LIQUIDATIONS[champ]];
  };
  return {
    rolesCreation: liste('rolesCreation'),
    rolesMandat: liste('rolesMandat'),
    rolesLecture: liste('rolesLecture'),
  };
}

/** Anomalies bloquantes, une par variable fautive (vide comprise), sans sa valeur. */
export function listerAnomaliesConfigLiquidations(env: Record<string, unknown>): string[] {
  const anomalies: string[] = [];
  for (const variable of Object.values(VARIABLES)) {
    const valeur = lire(env, variable);
    if (valeur === null) continue;
    const roles = decouper(valeur);
    if (roles.length === 0) {
      anomalies.push(`${variable} : au moins un rôle attendu (liste séparée par des virgules)`);
    } else if (roles.some((role) => !FORME_ROLE.test(role))) {
      anomalies.push(`${variable} : nom de rôle invalide (majuscules, chiffres et « _ » uniquement)`);
    }
  }
  return anomalies;
}
