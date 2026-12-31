import type { AuthenticatedUser } from '../auth/interfaces/auth.interfaces';

/**
 * Laboratoires — première version.
 *
 * Source : entretien Groupe 5B — travaux pratiques, matériel, rapport annuel ;
 * REGLES § 6.8 : commencer par le suivi des TP, des consommations et des
 * équipements. Aucun rôle de laboratoire n'est cité : le responsable se désigne
 * pour chaque laboratoire et tient le sien, quel que soit son rôle.
 *
 * HYPOTHÈSES, surchargeables sans modifier le code :
 * - `LABORATOIRES_ROLES_GESTION` : création des laboratoires, désignation des
 *   responsables et toute saisie (défaut : DGA_ETUDES) ;
 * - `LABORATOIRES_ROLES_LECTURE` : consultation de tous les laboratoires, en
 *   plus des précédents (défaut : DIRECTEUR_GENERAL).
 */
export interface ConfigLaboratoires {
  rolesGestion: string[];
  rolesLecture: string[];
}

export const CONFIG_LABORATOIRES = Symbol('CONFIG_LABORATOIRES');

export type Appelant = Pick<AuthenticatedUser, 'id' | 'roles'>;

const LISTES = {
  rolesGestion: { variable: 'LABORATOIRES_ROLES_GESTION', defaut: ['DGA_ETUDES'] },
  rolesLecture: { variable: 'LABORATOIRES_ROLES_LECTURE', defaut: ['DIRECTEUR_GENERAL'] },
} as const;

const FORME_ROLE = /^[A-Z][A-Z0-9_]*$/;

function decouper(valeur: unknown): string[] {
  if (typeof valeur !== 'string') return [];
  return [...new Set(valeur.split(',').map((role) => role.trim()).filter(Boolean))];
}

export function lireConfigLaboratoires(env: Record<string, unknown>): ConfigLaboratoires {
  const liste = (champ: keyof typeof LISTES): string[] => {
    const roles = decouper(env[LISTES[champ].variable]);
    return roles.length > 0 ? roles : [...LISTES[champ].defaut];
  };
  return { rolesGestion: liste('rolesGestion'), rolesLecture: liste('rolesLecture') };
}

export const gereTout = (c: ConfigLaboratoires, user: Appelant): boolean =>
  user.roles.some((role) => c.rolesGestion.includes(role));

export const consulteTout = (c: ConfigLaboratoires, user: Appelant): boolean =>
  gereTout(c, user) || user.roles.some((role) => c.rolesLecture.includes(role));

/** Anomalies bloquantes, une par variable fautive (vide comprise), sans sa valeur. */
export function listerAnomaliesConfigLaboratoires(env: Record<string, unknown>): string[] {
  return Object.values(LISTES).flatMap(({ variable }) => {
    if (typeof env[variable] !== 'string') return [];
    const roles = decouper(env[variable]);
    return roles.length > 0 && roles.every((role) => FORME_ROLE.test(role))
      ? []
      : [`${variable} : liste de rôles attendue (majuscules, chiffres et « _ »)`];
  });
}
