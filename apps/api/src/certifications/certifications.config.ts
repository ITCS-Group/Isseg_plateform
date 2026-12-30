/**
 * Certifications du Centre d'innovation pédagogique — première version.
 *
 * Source : entretien Groupe 5a — certificats obtenus après deux regroupements
 * et du travail à distance ; besoin de suivre l'assiduité et de produire les
 * certificats avec un QR code. L'assiduité exigée n'est pas citée : le centre
 * la fixe pour chaque session, il n'y a pas de valeur par défaut.
 *
 * HYPOTHÈSES, surchargeables sans modifier le code :
 * - `CERTIFICATIONS_ROLES_GESTION` : sessions, participants, présences,
 *   résultats et certificats (défaut : DIRECTEUR_INNOVATION) ;
 * - `CERTIFICATIONS_ROLES_LECTURE` : consultation, en plus des précédents
 *   (défaut : DIRECTEUR_GENERAL).
 */
export interface ConfigCertifications {
  rolesGestion: string[];
  rolesLecture: string[];
}

export const CONFIG_CERTIFICATIONS = Symbol('CONFIG_CERTIFICATIONS');

const LISTES = {
  rolesGestion: { variable: 'CERTIFICATIONS_ROLES_GESTION', defaut: ['DIRECTEUR_INNOVATION'] },
  rolesLecture: { variable: 'CERTIFICATIONS_ROLES_LECTURE', defaut: ['DIRECTEUR_GENERAL'] },
} as const;

const FORME_ROLE = /^[A-Z][A-Z0-9_]*$/;

function decouper(valeur: unknown): string[] {
  if (typeof valeur !== 'string') return [];
  return [...new Set(valeur.split(',').map((role) => role.trim()).filter(Boolean))];
}

export function lireConfigCertifications(env: Record<string, unknown>): ConfigCertifications {
  const liste = (champ: keyof typeof LISTES): string[] => {
    const roles = decouper(env[LISTES[champ].variable]);
    return roles.length > 0 ? roles : [...LISTES[champ].defaut];
  };
  return { rolesGestion: liste('rolesGestion'), rolesLecture: liste('rolesLecture') };
}

/** Qui consulte : la gestion, puis les rôles de lecture. */
export const rolesConsultation = (c: ConfigCertifications): string[] => [
  ...new Set([...c.rolesGestion, ...c.rolesLecture]),
];

/** Anomalies bloquantes, une par variable fautive (vide comprise), sans sa valeur. */
export function listerAnomaliesConfigCertifications(env: Record<string, unknown>): string[] {
  return Object.values(LISTES).flatMap(({ variable }) => {
    if (typeof env[variable] !== 'string') return [];
    const roles = decouper(env[variable]);
    return roles.length > 0 && roles.every((role) => FORME_ROLE.test(role))
      ? []
      : [`${variable} : liste de rôles attendue (majuscules, chiffres et « _ »)`];
  });
}
