/**
 * Reprise après abandon (chantier S-07).
 *
 * Source : entretien Groupe 2 (Secrétariat central, § 3.6) — l'étudiant
 * adresse sa demande de reprise au Secrétariat central, qui la fait circuler
 * (section, département, décision, transmission, exécution par la Scolarité).
 * La circulation elle-même est le circuit `REPRISE_COURS` (C-04) ; le
 * décideur se règle dans sa configuration (`CIRCUIT_REPRISE_COURS_ROLES_DECISION`).
 *
 * HYPOTHÈSES DE PREMIÈRE VERSION, surchargeables sans modifier le code :
 * - `ABANDON_REPRISE_ROLES_DEMANDE` : rôles qui enregistrent une demande au
 *   nom de l'étudiant (défaut : SECRETARIAT_CENTRAL, SCOLARITE) ;
 * - `ABANDON_REPRISE_PAR_ETUDIANT` : l'étudiant concerné dépose lui-même sa
 *   demande depuis son compte (défaut : true).
 *
 * Même organisation que les autres configurations : `lireConfigAbandon`
 * (`config/configuration.ts`), `listerAnomaliesConfigAbandon`
 * (`config/env.validation.ts`), sans jamais citer une valeur.
 */

export interface ConfigAbandon {
  /** Rôles qui déposent une demande de reprise au nom d'un étudiant. */
  rolesDemandeReprise: string[];
  /** L'étudiant concerné dépose lui-même sa demande. */
  demandeParEtudiant: boolean;
}

export const CONFIG_ABANDON = Symbol('CONFIG_ABANDON');

export const ROLES_DEMANDE_REPRISE_DEFAUT: readonly string[] = Object.freeze([
  'SECRETARIAT_CENTRAL',
  'SCOLARITE',
]);

const VARIABLE_ROLES = 'ABANDON_REPRISE_ROLES_DEMANDE';
const VARIABLE_PAR_ETUDIANT = 'ABANDON_REPRISE_PAR_ETUDIANT';

/** Rôles : majuscules, chiffres et « _ ». */
const FORME_CODE = /^[A-Z][A-Z0-9_]*$/;

function lire(env: Record<string, unknown>, cle: string): string | null {
  const valeur = env[cle];
  return typeof valeur === 'string' ? valeur.trim() : null;
}

function decouper(valeur: string): string[] {
  return [
    ...new Set(
      valeur
        .split(',')
        .map((code) => code.trim())
        .filter(Boolean),
    ),
  ];
}

export function lireConfigAbandon(env: Record<string, unknown>): ConfigAbandon {
  const roles = lire(env, VARIABLE_ROLES);
  const codes = roles !== null ? decouper(roles) : [];
  return {
    rolesDemandeReprise: codes.length > 0 ? codes : [...ROLES_DEMANDE_REPRISE_DEFAUT],
    demandeParEtudiant: lire(env, VARIABLE_PAR_ETUDIANT)?.toLowerCase() !== 'false',
  };
}

/** Anomalies bloquantes, une par variable fautive (vide comprise), sans sa valeur. */
export function listerAnomaliesConfigAbandon(env: Record<string, unknown>): string[] {
  const anomalies: string[] = [];
  const roles = lire(env, VARIABLE_ROLES);
  if (roles !== null) {
    const codes = decouper(roles);
    if (codes.length === 0) {
      anomalies.push(`${VARIABLE_ROLES} : au moins un rôle attendu (liste séparée par des virgules)`);
    } else if (codes.some((code) => !FORME_CODE.test(code))) {
      anomalies.push(`${VARIABLE_ROLES} : rôle invalide (majuscules, chiffres et « _ » uniquement)`);
    }
  }
  const parEtudiant = lire(env, VARIABLE_PAR_ETUDIANT);
  if (parEtudiant !== null && !['true', 'false'].includes(parEtudiant.toLowerCase())) {
    anomalies.push(`${VARIABLE_PAR_ETUDIANT} : true ou false attendu`);
  }
  return anomalies;
}
