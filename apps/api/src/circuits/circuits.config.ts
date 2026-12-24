import {
  DEFINITIONS_CIRCUITS,
  type DefinitionCircuit,
  type NatureEtapeCircuit,
} from './circuits.definitions';

/**
 * Configuration des circuits paramétrables (chantier C-04).
 *
 * HYPOTHÈSES DE PREMIÈRE VERSION, surchargeables sans modifier le code :
 * - `CIRCUITS_ROLES_SUIVI` : rôles qui consultent toutes les instances et
 *   déclenchent les relances (défaut : SECRETARIAT_CENTRAL, DGA_ETUDES) ;
 * - `CIRCUITS_RELANCE_INTERVALLE_JOURS` : intervalle minimal entre deux
 *   relances d'une même étape en retard (défaut 2, de 1 à 30) ;
 * - pour chaque circuit `<CODE>` et chaque étape `<ETAPE>` :
 *   `CIRCUIT_<CODE>_ETAPES` (ordre et présence des étapes, parmi celles de
 *   la définition), `CIRCUIT_<CODE>_ROLES_<ETAPE>` (rôles responsables) et
 *   `CIRCUIT_<CODE>_DELAI_JOURS_<ETAPE>` (délai, de 1 à 365 jours).
 *
 * Même organisation que les autres configurations : `lireConfigCircuits`
 * (`config/configuration.ts`), `listerAnomaliesConfigCircuits`
 * (`config/env.validation.ts`), sans jamais citer une valeur.
 */

/** Étape telle qu'appliquée, et figée dans chaque instance au lancement. */
export interface EtapeCircuit {
  code: string;
  libelle: string;
  nature: NatureEtapeCircuit;
  roles: string[];
  delaiJours: number;
}

export interface CircuitResolu {
  code: string;
  libelle: string;
  categorie: DefinitionCircuit['categorie'];
  etapes: EtapeCircuit[];
}

export interface ConfigCircuits {
  rolesSuivi: string[];
  relanceIntervalleJours: number;
  circuits: Record<string, CircuitResolu>;
}

export const CONFIG_CIRCUITS = Symbol('CONFIG_CIRCUITS');

export const ROLES_SUIVI_DEFAUT: readonly string[] = Object.freeze(['SECRETARIAT_CENTRAL', 'DGA_ETUDES']);
export const RELANCE_INTERVALLE_DEFAUT = 2;

const VARIABLE_ROLES_SUIVI = 'CIRCUITS_ROLES_SUIVI';
const VARIABLE_RELANCE = 'CIRCUITS_RELANCE_INTERVALLE_JOURS';
const FORME_CODE = /^[A-Z][A-Z0-9_]*$/;

const variableEtapes = (circuit: string) => `CIRCUIT_${circuit}_ETAPES`;
const variableRoles = (circuit: string, etape: string) => `CIRCUIT_${circuit}_ROLES_${etape}`;
const variableDelai = (circuit: string, etape: string) => `CIRCUIT_${circuit}_DELAI_JOURS_${etape}`;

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

function entier(valeur: string, min: number, max: number): number | null {
  if (!/^\d+$/.test(valeur)) return null;
  const n = Number(valeur);
  return n >= min && n <= max ? n : null;
}

/** Liste de codes valide, ou null (absente, vide ou mal formée). */
function codes(env: Record<string, unknown>, cle: string): string[] | null {
  const valeur = lire(env, cle);
  if (valeur === null) return null;
  const liste = decouper(valeur);
  return liste.length > 0 && liste.every((c) => FORME_CODE.test(c)) ? liste : null;
}

function resoudre(env: Record<string, unknown>, definition: DefinitionCircuit): CircuitResolu {
  const connues = new Map(definition.etapes.map((e) => [e.code, e]));
  const ordre = codes(env, variableEtapes(definition.code));
  const retenues = ordre && ordre.every((c) => connues.has(c)) ? ordre : definition.etapes.map((e) => e.code);
  return {
    code: definition.code,
    libelle: definition.libelle,
    categorie: definition.categorie,
    etapes: retenues.map((code) => {
      const etape = connues.get(code)!;
      const delai = lire(env, variableDelai(definition.code, code));
      return {
        code,
        libelle: etape.libelle,
        nature: etape.nature,
        roles: codes(env, variableRoles(definition.code, code)) ?? [...etape.roles],
        delaiJours: (delai !== null ? entier(delai, 1, 365) : null) ?? etape.delaiJours,
      };
    }),
  };
}

export function lireConfigCircuits(
  env: Record<string, unknown>,
  definitions: readonly DefinitionCircuit[] = DEFINITIONS_CIRCUITS,
): ConfigCircuits {
  const relance = lire(env, VARIABLE_RELANCE);
  return {
    rolesSuivi: codes(env, VARIABLE_ROLES_SUIVI) ?? [...ROLES_SUIVI_DEFAUT],
    relanceIntervalleJours: (relance !== null ? entier(relance, 1, 30) : null) ?? RELANCE_INTERVALLE_DEFAUT,
    circuits: Object.fromEntries(definitions.map((d) => [d.code, resoudre(env, d)])),
  };
}

/** Anomalies bloquantes, une par variable fautive (vide comprise), sans sa valeur. */
export function listerAnomaliesConfigCircuits(
  env: Record<string, unknown>,
  definitions: readonly DefinitionCircuit[] = DEFINITIONS_CIRCUITS,
): string[] {
  const anomalies: string[] = [];
  const listeRoles = (cle: string) => {
    if (lire(env, cle) !== null && codes(env, cle) === null) {
      anomalies.push(
        `${cle} : liste de rôles attendue (majuscules, chiffres et « _ », séparés par des virgules)`,
      );
    }
  };
  const nombre = (cle: string, min: number, max: number) => {
    const valeur = lire(env, cle);
    if (valeur !== null && entier(valeur, min, max) === null) {
      anomalies.push(`${cle} : nombre entier attendu, entre ${min} et ${max}`);
    }
  };

  listeRoles(VARIABLE_ROLES_SUIVI);
  nombre(VARIABLE_RELANCE, 1, 30);
  for (const definition of definitions) {
    const cle = variableEtapes(definition.code);
    if (lire(env, cle) !== null) {
      const ordre = codes(env, cle);
      const connues = definition.etapes.map((e) => e.code);
      if (ordre === null || !ordre.every((c) => connues.includes(c))) {
        anomalies.push(`${cle} : liste d'étapes attendue, parmi ${connues.join(', ')}`);
      }
    }
    for (const etape of definition.etapes) {
      listeRoles(variableRoles(definition.code, etape.code));
      nombre(variableDelai(definition.code, etape.code), 1, 365);
    }
  }
  return anomalies;
}
