/**
 * Énergie — groupes électrogènes et coupures de courant (chantier MB-02).
 *
 * Source : entretien Groupe 6 (service technique) — suivi du carburant du
 * groupe électrogène et des coupures. Aucune valeur (seuil, unité, rôles)
 * n'y est donnée : ce sont des hypothèses de première version.
 *
 * HYPOTHÈSES DE PREMIÈRE VERSION, surchargeables sans modifier le code :
 * - `ENERGIE_ROLES_SAISIE` : relevés de carburant et journal des coupures
 *   (défaut : CHARGE_TRAVAUX) ;
 * - `ENERGIE_ROLES_GESTION` : création et modification des groupes
 *   électrogènes (défaut : ADMIN, CHARGE_TRAVAUX) ;
 * - `ENERGIE_ROLES_LECTURE` : consultation, en plus des listes précédentes
 *   et de la suivante (défaut : DAF, DIRECTEUR_GENERAL) ;
 * - `ENERGIE_ROLES_ALERTE` : destinataires de l'alerte de niveau bas
 *   (défaut : CHARGE_TRAVAUX, DAF) ;
 * - `ENERGIE_SEUIL_ALERTE_POURCENT` : seuil d'alerte en pourcentage de la
 *   capacité, pour un groupe sans seuil propre (défaut : 25).
 *
 * Même organisation que les autres configurations : `lireConfigEnergie`
 * (`config/configuration.ts`), `listerAnomaliesConfigEnergie`
 * (`config/env.validation.ts`), sans jamais citer une valeur.
 */

export interface ConfigEnergie {
  rolesSaisie: string[];
  rolesGestion: string[];
  rolesLecture: string[];
  rolesAlerte: string[];
  /** Pourcentage entier de la capacité (1 à 99). */
  seuilAlertePourcent: number;
}

export const CONFIG_ENERGIE = Symbol('CONFIG_ENERGIE');

const LISTES = {
  rolesSaisie: { variable: 'ENERGIE_ROLES_SAISIE', defaut: ['CHARGE_TRAVAUX'] },
  rolesGestion: { variable: 'ENERGIE_ROLES_GESTION', defaut: ['ADMIN', 'CHARGE_TRAVAUX'] },
  rolesLecture: { variable: 'ENERGIE_ROLES_LECTURE', defaut: ['DAF', 'DIRECTEUR_GENERAL'] },
  rolesAlerte: { variable: 'ENERGIE_ROLES_ALERTE', defaut: ['CHARGE_TRAVAUX', 'DAF'] },
} as const;

const VARIABLE_SEUIL = 'ENERGIE_SEUIL_ALERTE_POURCENT';
const SEUIL_DEFAUT = 25;

const FORME_ROLE = /^[A-Z][A-Z0-9_]*$/;
const FORME_POURCENT = /^\d{1,2}$/;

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

function pourcentValide(valeur: string | null): valeur is string {
  return valeur !== null && FORME_POURCENT.test(valeur) && Number(valeur) >= 1 && Number(valeur) <= 99;
}

export function lireConfigEnergie(env: Record<string, unknown>): ConfigEnergie {
  const liste = (champ: keyof typeof LISTES): string[] => {
    const valeur = lire(env, LISTES[champ].variable);
    const roles = valeur !== null ? decouper(valeur) : [];
    return roles.length > 0 ? roles : [...LISTES[champ].defaut];
  };
  const seuil = lire(env, VARIABLE_SEUIL);
  return {
    rolesSaisie: liste('rolesSaisie'),
    rolesGestion: liste('rolesGestion'),
    rolesLecture: liste('rolesLecture'),
    rolesAlerte: liste('rolesAlerte'),
    seuilAlertePourcent: pourcentValide(seuil) ? Number(seuil) : SEUIL_DEFAUT,
  };
}

/** Anomalies bloquantes, une par variable fautive (vide comprise), sans sa valeur. */
export function listerAnomaliesConfigEnergie(env: Record<string, unknown>): string[] {
  const anomalies: string[] = [];
  for (const { variable } of Object.values(LISTES)) {
    const valeur = lire(env, variable);
    if (valeur === null) continue;
    const roles = decouper(valeur);
    if (roles.length === 0) {
      anomalies.push(`${variable} : au moins un rôle attendu (liste séparée par des virgules)`);
    } else if (roles.some((role) => !FORME_ROLE.test(role))) {
      anomalies.push(`${variable} : nom de rôle invalide (majuscules, chiffres et « _ » uniquement)`);
    }
  }
  const seuil = lire(env, VARIABLE_SEUIL);
  if (seuil !== null && !pourcentValide(seuil)) {
    anomalies.push(`${VARIABLE_SEUIL} : pourcentage entier de 1 à 99 attendu`);
  }
  return anomalies;
}
