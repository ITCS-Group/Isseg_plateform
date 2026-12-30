/**
 * Admission en master — première version.
 *
 * Source : entretien Groupe 5B (Recherche et Formation) — pièces par
 * programme, frais de dossier non remboursables dont l'acceptation se trace,
 * test écrit et oral, moyenne d'au moins 5 sur 10, dans la limite des places.
 *
 * HYPOTHÈSES, surchargeables sans modifier le code :
 * - `ADMISSION_MASTER_ROLES_GESTION` : ouvre les campagnes, enregistre les
 *   candidatures et saisit les notes. Le service Recherche et Formation n'a
 *   pas de rôle : DGA Études par défaut, comme pour les mémoires ;
 * - `ADMISSION_MASTER_ROLES_DECISION` : admet, met en attente ou refuse ;
 * - `ADMISSION_MASTER_ROLES_LECTURE` : consulte, en plus des précédents ;
 * - `ADMISSION_MASTER_MOYENNE_MINIMUM` : moyenne exigée, sur 10 (1 à 10) ;
 * - `ADMISSION_MASTER_POIDS_ECRIT` : part de l'écrit dans la moyenne, en %
 *   (0 à 100) ; le reste revient à l'oral.
 */
export interface ConfigAdmissionMaster {
  rolesGestion: string[];
  rolesDecision: string[];
  rolesLecture: string[];
  moyenneMinimum: number;
  poidsEcrit: number;
}

export const CONFIG_ADMISSION_MASTER = Symbol('CONFIG_ADMISSION_MASTER');

const ROLES = {
  rolesGestion: { variable: 'ADMISSION_MASTER_ROLES_GESTION', defaut: ['DGA_ETUDES'] },
  rolesDecision: { variable: 'ADMISSION_MASTER_ROLES_DECISION', defaut: ['DGA_ETUDES'] },
  rolesLecture: { variable: 'ADMISSION_MASTER_ROLES_LECTURE', defaut: ['DIRECTEUR_GENERAL'] },
} as const;

const NOMBRES = {
  moyenneMinimum: { variable: 'ADMISSION_MASTER_MOYENNE_MINIMUM', defaut: 5, min: 1, max: 10 },
  poidsEcrit: { variable: 'ADMISSION_MASTER_POIDS_ECRIT', defaut: 50, min: 0, max: 100 },
} as const;

const FORME_ROLE = /^[A-Z][A-Z0-9_]*$/;

function lire(env: Record<string, unknown>, cle: string): string | null {
  const valeur = env[cle];
  if (typeof valeur === 'number') return String(valeur);
  return typeof valeur === 'string' ? valeur.trim() : null;
}

function decouper(valeur: string | null): string[] {
  return [...new Set((valeur ?? '').split(',').map((role) => role.trim()).filter(Boolean))];
}

function entier(valeur: string | null, min: number, max: number): number | null {
  if (valeur === null || !/^\d{1,3}$/.test(valeur)) return null;
  const nombre = Number(valeur);
  return nombre >= min && nombre <= max ? nombre : null;
}

export function lireConfigAdmissionMaster(env: Record<string, unknown>): ConfigAdmissionMaster {
  const roles = (champ: keyof typeof ROLES): string[] => {
    const saisis = decouper(lire(env, ROLES[champ].variable));
    return saisis.length > 0 ? saisis : [...ROLES[champ].defaut];
  };
  const nombre = (champ: keyof typeof NOMBRES): number => {
    const { variable, defaut, min, max } = NOMBRES[champ];
    return entier(lire(env, variable), min, max) ?? defaut;
  };
  return {
    rolesGestion: roles('rolesGestion'),
    rolesDecision: roles('rolesDecision'),
    rolesLecture: roles('rolesLecture'),
    moyenneMinimum: nombre('moyenneMinimum'),
    poidsEcrit: nombre('poidsEcrit'),
  };
}

/** Anomalies bloquantes, une par variable fautive (vide comprise), sans sa valeur. */
export function listerAnomaliesConfigAdmissionMaster(env: Record<string, unknown>): string[] {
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
