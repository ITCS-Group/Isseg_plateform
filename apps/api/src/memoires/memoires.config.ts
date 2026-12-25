/**
 * Mémoires de fin d'études (chantier R-01).
 *
 * Sources : REGLES § 6.8 (cycle de vie : sujet, encadrant, jury, validations ;
 * prévention des doublons de sujets), entretien Groupe 5B.
 *
 * HYPOTHÈSES DE PREMIÈRE VERSION, surchargeables sans modifier le code :
 * - `MEMOIRES_ROLES_GESTION` : suit les mémoires, désigne l'encadrant et le
 *   jury, saisit le résultat. Le service Recherche et Formation n'a pas de rôle :
 *   DGA Études par défaut ;
 * - `MEMOIRES_ROLES_DECISION_SUJET` : valide ou refuse un sujet ;
 * - `MEMOIRES_ROLES_LECTURE` : consulte tout, en plus des précédents ;
 * - `MEMOIRES_JURY_MINIMUM` : membres du jury exigés (1 à 10) ;
 * - `MEMOIRES_SEUIL_RESSEMBLANCE` : ressemblance (en %) à partir de laquelle
 *   un sujet est signalé (10 à 100).
 *
 * Un rôle à périmètre (chef de département, de section…) inscrit dans une de
 * ces listes n'agit et ne lit que dans son périmètre (B-03).
 */
export interface ConfigMemoires {
  rolesGestion: string[];
  rolesDecisionSujet: string[];
  rolesLecture: string[];
  juryMinimum: number;
  seuilRessemblance: number;
}

export const CONFIG_MEMOIRES = Symbol('CONFIG_MEMOIRES');

const ROLES = {
  rolesGestion: { variable: 'MEMOIRES_ROLES_GESTION', defaut: ['DGA_ETUDES'] },
  rolesDecisionSujet: { variable: 'MEMOIRES_ROLES_DECISION_SUJET', defaut: ['DGA_ETUDES'] },
  rolesLecture: { variable: 'MEMOIRES_ROLES_LECTURE', defaut: ['DIRECTEUR_GENERAL'] },
} as const;

const NOMBRES = {
  juryMinimum: { variable: 'MEMOIRES_JURY_MINIMUM', defaut: 3, min: 1, max: 10 },
  seuilRessemblance: { variable: 'MEMOIRES_SEUIL_RESSEMBLANCE', defaut: 45, min: 10, max: 100 },
} as const;

const FORME_ROLE = /^[A-Z][A-Z0-9_]*$/;

function lire(env: Record<string, unknown>, cle: string): string | null {
  const valeur = env[cle];
  if (typeof valeur === 'number') return String(valeur);
  return typeof valeur === 'string' ? valeur.trim() : null;
}

function decouper(valeur: string): string[] {
  return [...new Set(valeur.split(',').map((element) => element.trim()).filter(Boolean))];
}

function entier(valeur: string | null, min: number, max: number): number | null {
  if (valeur === null || !/^\d{1,3}$/.test(valeur)) return null;
  const nombre = Number(valeur);
  return nombre >= min && nombre <= max ? nombre : null;
}

export function lireConfigMemoires(env: Record<string, unknown>): ConfigMemoires {
  const roles = ({ variable, defaut }: { variable: string; defaut: readonly string[] }): string[] => {
    const elements = decouper(lire(env, variable) ?? '');
    return elements.length > 0 ? elements : [...defaut];
  };
  const nombre = ({ variable, defaut, min, max }: (typeof NOMBRES)[keyof typeof NOMBRES]): number =>
    entier(lire(env, variable), min, max) ?? defaut;
  return {
    rolesGestion: roles(ROLES.rolesGestion),
    rolesDecisionSujet: roles(ROLES.rolesDecisionSujet),
    rolesLecture: roles(ROLES.rolesLecture),
    juryMinimum: nombre(NOMBRES.juryMinimum),
    seuilRessemblance: nombre(NOMBRES.seuilRessemblance),
  };
}

/** Anomalies bloquantes, une par variable fautive (vide comprise), sans sa valeur. */
export function listerAnomaliesConfigMemoires(env: Record<string, unknown>): string[] {
  const anomalies: string[] = [];
  for (const { variable } of Object.values(ROLES)) {
    const valeur = lire(env, variable);
    if (valeur === null) continue;
    const roles = decouper(valeur);
    if (roles.length === 0 || !roles.every((role) => FORME_ROLE.test(role))) {
      anomalies.push(`${variable} : liste de rôles attendue (majuscules, chiffres et « _ »)`);
    }
  }
  for (const { variable, min, max } of Object.values(NOMBRES)) {
    const valeur = lire(env, variable);
    if (valeur !== null && entier(valeur, min, max) === null) {
      anomalies.push(`${variable} : nombre entier de ${min} à ${max} attendu`);
    }
  }
  return anomalies;
}
