/**
 * Rôles du workflow de correction des notes après publication (chantier N-06).
 *
 * Sources : le plan (« demande motivée, approbation par le DG, version
 * rectificative, historique ») et REGLES_IMPLEMENTATION § 6.1. Qui peut
 * DEMANDER une correction n'est fixé par aucune source : c'est une HYPOTHÈSE
 * DE PREMIÈRE VERSION, donc une configuration (REGLES § 2 règle 1),
 * surchargeable sans modifier le code :
 *
 *   CORRECTION_NOTES_ROLES_DEMANDE=ENSEIGNANT,CHEF_SECTION
 *   CORRECTION_NOTES_ROLES_DECISION=DIRECTEUR_GENERAL
 *
 * Valeurs par défaut :
 * - demande : `ENSEIGNANT` (le titulaire du cours, auteur des notes) et
 *   `CHEF_SECTION` (dans son périmètre : la section instruit les
 *   réclamations, entretien Groupe 3) ;
 * - décision : `DIRECTEUR_GENERAL` (plan : « approbation par le DG »).
 *
 * Même modèle que `lot-notes/circuit-notes.config.ts` : `lireConfigCorrectionNotes`
 * est appelée par `config/configuration.ts`, `listerAnomaliesConfigCorrectionNotes`
 * par `config/env.validation.ts` (refus au démarrage d'une valeur vide ou mal
 * formée, sans jamais citer la valeur).
 */

export interface ConfigCorrectionNotes {
  /** Rôles autorisés à demander une correction ; jamais vide. */
  rolesDemande: string[];
  /** Rôles autorisés à approuver ou refuser une demande ; jamais vide. */
  rolesDecision: string[];
}

export const ROLES_DEMANDE_CORRECTION_DEFAUT: readonly string[] = Object.freeze([
  'ENSEIGNANT',
  'CHEF_SECTION',
]);
export const ROLES_DECISION_CORRECTION_DEFAUT: readonly string[] = Object.freeze(['DIRECTEUR_GENERAL']);

export const VARIABLE_ROLES_DEMANDE = 'CORRECTION_NOTES_ROLES_DEMANDE';
export const VARIABLE_ROLES_DECISION = 'CORRECTION_NOTES_ROLES_DECISION';

/** Forme d'un nom de rôle (`Role.nomRole`) : majuscules, chiffres, soulignés. */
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

function lireRoles(env: Record<string, unknown>, cle: string, defaut: readonly string[]): string[] {
  const valeur = lire(env, cle);
  const roles = valeur ? decouper(valeur) : [];
  return roles.length > 0 ? roles : [...defaut];
}

export function lireConfigCorrectionNotes(env: Record<string, unknown>): ConfigCorrectionNotes {
  return {
    rolesDemande: lireRoles(env, VARIABLE_ROLES_DEMANDE, ROLES_DEMANDE_CORRECTION_DEFAUT),
    rolesDecision: lireRoles(env, VARIABLE_ROLES_DECISION, ROLES_DECISION_CORRECTION_DEFAUT),
  };
}

/** Anomalies bloquantes, une par variable fautive, sans sa valeur. */
export function listerAnomaliesConfigCorrectionNotes(env: Record<string, unknown>): string[] {
  const anomalies: string[] = [];
  for (const cle of [VARIABLE_ROLES_DEMANDE, VARIABLE_ROLES_DECISION]) {
    const valeur = lire(env, cle);
    if (valeur === null) continue;
    const roles = decouper(valeur);
    if (roles.length === 0) {
      anomalies.push(`${cle} : au moins un rôle attendu (liste séparée par des virgules)`);
    } else if (roles.some((role) => !FORME_ROLE.test(role))) {
      anomalies.push(`${cle} : nom de rôle invalide (majuscules, chiffres et « _ » uniquement)`);
    }
  }
  return anomalies;
}
