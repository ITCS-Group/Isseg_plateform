/**
 * Installation en section et écarts d'effectifs (chantier S-04).
 *
 * Source : entretien Groupe 3 (chefs de département, § 4) — le chef de
 * section établit la fiche d'installation à partir du reçu de la Scolarité ;
 * le système compare l'effectif inscrit à la Scolarité à l'effectif installé
 * en section et alerte sur l'écart (exemple cité : 35 absents sur environ
 * 650). Un écart non résolu fait courir le risque de suspendre à tort le
 * paiement d'étudiants réguliers.
 *
 * HYPOTHÈSES DE PREMIÈRE VERSION, surchargeables sans modifier le code :
 * - `INSTALLATION_ROLES_SAISIE` : rôles qui établissent et annulent une
 *   installation (défaut : CHEF_SECTION). Un rôle à périmètre (B-03) n'agit
 *   que dans ses sections ; un autre rôle, partout ;
 * - `INSTALLATION_ROLES_LECTURE` : rôles qui consultent les fiches et les
 *   écarts sans restriction (défaut : ADMIN, SCOLARITE, DGA_ETUDES,
 *   DIRECTEUR_GENERAL). Les rôles à périmètre consultent leur périmètre ;
 * - `INSTALLATION_ROLES_ALERTE` : rôles destinataires d'une alerte d'écart
 *   (défaut : SCOLARITE).
 *
 * Même organisation que les autres configurations : `lireConfigInstallation`
 * (`config/configuration.ts`), `listerAnomaliesConfigInstallation`
 * (`config/env.validation.ts`), sans jamais citer une valeur.
 */

export interface ConfigInstallation {
  rolesSaisie: string[];
  rolesLecture: string[];
  rolesAlerte: string[];
}

export const CONFIG_INSTALLATION = Symbol('CONFIG_INSTALLATION');

const VARIABLES: Record<keyof ConfigInstallation, string> = {
  rolesSaisie: 'INSTALLATION_ROLES_SAISIE',
  rolesLecture: 'INSTALLATION_ROLES_LECTURE',
  rolesAlerte: 'INSTALLATION_ROLES_ALERTE',
};

export const DEFAUTS_INSTALLATION: Readonly<Record<keyof ConfigInstallation, readonly string[]>> =
  Object.freeze({
    rolesSaisie: Object.freeze(['CHEF_SECTION']),
    rolesLecture: Object.freeze(['ADMIN', 'SCOLARITE', 'DGA_ETUDES', 'DIRECTEUR_GENERAL']),
    rolesAlerte: Object.freeze(['SCOLARITE']),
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

export function lireConfigInstallation(env: Record<string, unknown>): ConfigInstallation {
  const liste = (champ: keyof ConfigInstallation): string[] => {
    const valeur = lire(env, VARIABLES[champ]);
    const roles = valeur !== null ? decouper(valeur) : [];
    return roles.length > 0 ? roles : [...DEFAUTS_INSTALLATION[champ]];
  };
  return {
    rolesSaisie: liste('rolesSaisie'),
    rolesLecture: liste('rolesLecture'),
    rolesAlerte: liste('rolesAlerte'),
  };
}

/** Anomalies bloquantes, une par variable fautive (vide comprise), sans sa valeur. */
export function listerAnomaliesConfigInstallation(env: Record<string, unknown>): string[] {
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
