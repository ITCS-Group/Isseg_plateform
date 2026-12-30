/**
 * Emploi du temps — première version.
 *
 * Les entretiens citent les emplois du temps et les salles sans en donner les
 * règles : tout ce qui suit est une HYPOTHÈSE, surchargeable sans modifier le
 * code :
 * - `EMPLOI_DU_TEMPS_ROLES_SAISIE` : dates des semestres, créneaux, séances
 *   annulées ou déplacées (défaut : SCOLARITE) ;
 * - `EMPLOI_DU_TEMPS_ROLES_LECTURE` : consultation de toutes les classes, en
 *   plus des précédents (défaut : ADMIN, DGA_ETUDES).
 *
 * Les rôles à périmètre (chef de département, de section, secrétaire) lisent
 * les classes de leur périmètre sans réglage ; inscrits dans la liste de
 * saisie, ils n'agissent que dans ce périmètre (B-03).
 */
export interface ConfigEmploiDuTemps {
  rolesSaisie: string[];
  rolesLecture: string[];
}

export const CONFIG_EMPLOI_DU_TEMPS = Symbol('CONFIG_EMPLOI_DU_TEMPS');

const LISTES = {
  rolesSaisie: { variable: 'EMPLOI_DU_TEMPS_ROLES_SAISIE', defaut: ['SCOLARITE'] },
  rolesLecture: { variable: 'EMPLOI_DU_TEMPS_ROLES_LECTURE', defaut: ['ADMIN', 'DGA_ETUDES'] },
} as const;

const FORME_ROLE = /^[A-Z][A-Z0-9_]*$/;

function decouper(valeur: unknown): string[] {
  if (typeof valeur !== 'string') return [];
  return [...new Set(valeur.split(',').map((role) => role.trim()).filter(Boolean))];
}

export function lireConfigEmploiDuTemps(env: Record<string, unknown>): ConfigEmploiDuTemps {
  const liste = (champ: keyof typeof LISTES): string[] => {
    const roles = decouper(env[LISTES[champ].variable]);
    return roles.length > 0 ? roles : [...LISTES[champ].defaut];
  };
  return { rolesSaisie: liste('rolesSaisie'), rolesLecture: liste('rolesLecture') };
}

/** Anomalies bloquantes, une par variable fautive (vide comprise), sans sa valeur. */
export function listerAnomaliesConfigEmploiDuTemps(env: Record<string, unknown>): string[] {
  return Object.values(LISTES).flatMap(({ variable }) => {
    if (typeof env[variable] !== 'string') return [];
    const roles = decouper(env[variable]);
    return roles.length > 0 && roles.every((role) => FORME_ROLE.test(role))
      ? []
      : [`${variable} : liste de rôles attendue (majuscules, chiffres et « _ »)`];
  });
}
