/**
 * Engagement de dépense (chantier F-02).
 *
 * Source : REGLES § 6.3 et entretien Groupe 1 (Finances) — chaîne de
 * dépense : la DAF constitue le dossier, le contrôle financier vérifie et
 * valide ou rejette, la Direction signe, l'agence comptable prend en charge ;
 * aucun utilisateur ne constitue et ne valide un même dossier.
 *
 * HYPOTHÈSES DE PREMIÈRE VERSION, surchargeables sans modifier le code (listes
 * de rôles séparées par des virgules) :
 * - `ENGAGEMENT_ROLES_CONSTITUTION` (défaut DAF) : création, modification,
 *   pièces, transmission, annulation ;
 * - `ENGAGEMENT_ROLES_CONTROLE` (défaut CONTROLEUR_FINANCIER) : visa ou rejet ;
 * - `ENGAGEMENT_ROLES_SIGNATURE` (défaut DIRECTEUR_GENERAL) : signature de la
 *   Direction ou rejet ;
 * - `ENGAGEMENT_ROLES_PRISE_EN_CHARGE` (défaut AGENT_COMPTABLE) : prise en
 *   charge par l'agence comptable ou rejet ;
 * - `ENGAGEMENT_PIECE_OBLIGATOIRE` (défaut true) : au moins une pièce
 *   justificative avant toute transmission ;
 * - `ENGAGEMENT_TYPES_ROLES_GESTION` (défaut DAF, CONTROLEUR_FINANCIER,
 *   chantier F-03) : tenue du référentiel des types de dépense et des pièces
 *   exigées. Le plan le fait remplir « avec le document de référence du
 *   contrôle financier » : le contrôle financier en fixe le contenu, la DAF,
 *   qui constitue les dossiers, en connaît les types ;
 * - `ENGAGEMENT_TYPE_OBLIGATOIRE` (défaut false, F-03) : un type de dépense
 *   est exigé avant la transmission. Désactivé tant que le référentiel n'est
 *   pas rempli (le document de référence n'est pas encore disponible) ; les
 *   pièces obligatoires du type choisi sont exigées dans tous les cas.
 *
 * Même organisation que les autres configurations : `lireConfigEngagements`
 * (`config/configuration.ts`), `listerAnomaliesConfigEngagements`
 * (`config/env.validation.ts`), sans jamais citer une valeur.
 */

export interface ConfigEngagements {
  rolesConstitution: string[];
  rolesControle: string[];
  rolesSignature: string[];
  rolesPriseEnCharge: string[];
  rolesTypesGestion: string[];
  pieceObligatoire: boolean;
  typeObligatoire: boolean;
}

export const CONFIG_ENGAGEMENTS = Symbol('CONFIG_ENGAGEMENTS');

type ListeRoles = Exclude<keyof ConfigEngagements, 'pieceObligatoire' | 'typeObligatoire'>;

const VARIABLES: Record<ListeRoles, string> = {
  rolesConstitution: 'ENGAGEMENT_ROLES_CONSTITUTION',
  rolesControle: 'ENGAGEMENT_ROLES_CONTROLE',
  rolesSignature: 'ENGAGEMENT_ROLES_SIGNATURE',
  rolesPriseEnCharge: 'ENGAGEMENT_ROLES_PRISE_EN_CHARGE',
  rolesTypesGestion: 'ENGAGEMENT_TYPES_ROLES_GESTION',
};

export const DEFAUTS_ENGAGEMENTS: Readonly<Record<ListeRoles, readonly string[]>> = Object.freeze({
  rolesConstitution: ['DAF'],
  rolesControle: ['CONTROLEUR_FINANCIER'],
  rolesSignature: ['DIRECTEUR_GENERAL'],
  rolesPriseEnCharge: ['AGENT_COMPTABLE'],
  rolesTypesGestion: ['DAF', 'CONTROLEUR_FINANCIER'],
});

const VARIABLE_PIECE_OBLIGATOIRE = 'ENGAGEMENT_PIECE_OBLIGATOIRE';
const VARIABLE_TYPE_OBLIGATOIRE = 'ENGAGEMENT_TYPE_OBLIGATOIRE';
const BOOLEENS: readonly string[] = [VARIABLE_PIECE_OBLIGATOIRE, VARIABLE_TYPE_OBLIGATOIRE];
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

export function lireConfigEngagements(env: Record<string, unknown>): ConfigEngagements {
  const liste = (champ: ListeRoles): string[] => {
    const valeur = lire(env, VARIABLES[champ]);
    const roles = valeur !== null ? decouper(valeur) : [];
    return roles.length > 0 ? roles : [...DEFAUTS_ENGAGEMENTS[champ]];
  };
  return {
    rolesConstitution: liste('rolesConstitution'),
    rolesControle: liste('rolesControle'),
    rolesSignature: liste('rolesSignature'),
    rolesPriseEnCharge: liste('rolesPriseEnCharge'),
    rolesTypesGestion: liste('rolesTypesGestion'),
    pieceObligatoire: lire(env, VARIABLE_PIECE_OBLIGATOIRE)?.toLowerCase() !== 'false',
    typeObligatoire: lire(env, VARIABLE_TYPE_OBLIGATOIRE)?.toLowerCase() === 'true',
  };
}

/** Anomalies bloquantes, une par variable fautive (vide comprise), sans sa valeur. */
export function listerAnomaliesConfigEngagements(env: Record<string, unknown>): string[] {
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
  for (const variable of BOOLEENS) {
    const valeur = lire(env, variable);
    if (valeur !== null && !['true', 'false'].includes(valeur.toLowerCase())) {
      anomalies.push(`${variable} : true ou false attendu`);
    }
  }
  return anomalies;
}
