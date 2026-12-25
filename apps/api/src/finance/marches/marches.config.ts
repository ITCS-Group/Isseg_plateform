/**
 * Marchés publics (chantier F-06).
 *
 * Source : plan § 6 (F-06), REGLES § 6.3 et entretien Groupe 1 (Finances) —
 * « marchés publics : planification → passation → exécution → contrôle →
 * liquidation, alertes de délai ». Aucun délai, aucun seuil réglementaire,
 * aucune liste de types ni de modes de passation n'a été communiqué (les
 * formulaires de passation sont attendus) : tout est paramétrable.
 *
 * HYPOTHÈSES DE PREMIÈRE VERSION, surchargeables sans modifier le code :
 * - `MARCHES_ROLES_GESTION` (défaut RESPONSABLE_MARCHES) : plans de
 *   passation, marchés, transitions et déclenchement des alertes ;
 * - `MARCHES_ROLES_LECTURE` (défaut DAF, CONTROLEUR_FINANCIER,
 *   DIRECTEUR_GENERAL, ADMIN) : consultation, en plus des rôles de gestion ;
 * - `MARCHES_DELAI_JOURS_<ETAPE>` pour PLANIFIE, EN_PASSATION, ATTRIBUE,
 *   EN_EXECUTION, CONTROLE (de 1 à 730 jours) : délai interne de l'étape,
 *   figé dans le marché à l'entrée dans l'étape. Valeurs par défaut
 *   arbitraires (30, 60, 15, 90, 15), à confirmer avec le responsable des
 *   marchés ;
 * - `MARCHES_ALERTE_INTERVALLE_JOURS` (défaut 2, de 1 à 30) : intervalle
 *   minimal entre deux alertes de dépassement d'un même marché ;
 * - `MARCHES_TYPES` et `MARCHES_MODES_PASSATION` (codes séparés par des
 *   virgules, vides par défaut) : référentiels fermés des types de marché et
 *   des modes de passation. Vides, la saisie est libre.
 *
 * Même organisation que les autres configurations : `lireConfigMarches`
 * (`config/configuration.ts`), `listerAnomaliesConfigMarches`
 * (`config/env.validation.ts`), sans jamais citer une valeur.
 */

/** Étapes à délai : toutes les étapes non terminales du cycle. */
export const ETAPES_A_DELAI = ['PLANIFIE', 'EN_PASSATION', 'ATTRIBUE', 'EN_EXECUTION', 'CONTROLE'] as const;
export type EtapeADelai = (typeof ETAPES_A_DELAI)[number];

export interface ConfigMarches {
  rolesGestion: string[];
  rolesLecture: string[];
  delaisJours: Record<EtapeADelai, number>;
  alerteIntervalleJours: number;
  /** Référentiel fermé des types de marché ; vide = saisie libre. */
  types: string[];
  /** Référentiel fermé des modes de passation ; vide = saisie libre. */
  modesPassation: string[];
}

export const CONFIG_MARCHES = Symbol('CONFIG_MARCHES');

export const DEFAUTS_MARCHES = Object.freeze({
  rolesGestion: Object.freeze(['RESPONSABLE_MARCHES']),
  rolesLecture: Object.freeze(['DAF', 'CONTROLEUR_FINANCIER', 'DIRECTEUR_GENERAL', 'ADMIN']),
  delaisJours: Object.freeze({
    PLANIFIE: 30,
    EN_PASSATION: 60,
    ATTRIBUE: 15,
    EN_EXECUTION: 90,
    CONTROLE: 15,
  } satisfies Record<EtapeADelai, number>),
  alerteIntervalleJours: 2,
});

const DELAI_MAX = 730;
const INTERVALLE_MAX = 30;

const VARIABLES_ROLES = {
  rolesGestion: 'MARCHES_ROLES_GESTION',
  rolesLecture: 'MARCHES_ROLES_LECTURE',
} as const;
const VARIABLES_REFERENTIELS = {
  types: 'MARCHES_TYPES',
  modesPassation: 'MARCHES_MODES_PASSATION',
} as const;
const VARIABLE_INTERVALLE = 'MARCHES_ALERTE_INTERVALLE_JOURS';
const variableDelai = (etape: EtapeADelai) => `MARCHES_DELAI_JOURS_${etape}`;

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

function nombre(env: Record<string, unknown>, cle: string, max: number, defaut: number): number {
  const valeur = lire(env, cle);
  return (valeur !== null ? entier(valeur, 1, max) : null) ?? defaut;
}

export function lireConfigMarches(env: Record<string, unknown>): ConfigMarches {
  const delaisJours = Object.fromEntries(
    ETAPES_A_DELAI.map((etape) => [
      etape,
      nombre(env, variableDelai(etape), DELAI_MAX, DEFAUTS_MARCHES.delaisJours[etape]),
    ]),
  ) as Record<EtapeADelai, number>;
  return {
    rolesGestion: codes(env, VARIABLES_ROLES.rolesGestion) ?? [...DEFAUTS_MARCHES.rolesGestion],
    rolesLecture: codes(env, VARIABLES_ROLES.rolesLecture) ?? [...DEFAUTS_MARCHES.rolesLecture],
    delaisJours,
    alerteIntervalleJours: nombre(
      env,
      VARIABLE_INTERVALLE,
      INTERVALLE_MAX,
      DEFAUTS_MARCHES.alerteIntervalleJours,
    ),
    // Vide (variable absente ou vide) = saisie libre.
    types: codes(env, VARIABLES_REFERENTIELS.types) ?? [],
    modesPassation: codes(env, VARIABLES_REFERENTIELS.modesPassation) ?? [],
  };
}

/** Anomalies bloquantes, une par variable fautive, sans sa valeur. */
export function listerAnomaliesConfigMarches(env: Record<string, unknown>): string[] {
  const anomalies: string[] = [];
  for (const variable of Object.values(VARIABLES_ROLES)) {
    const valeur = lire(env, variable);
    if (valeur === null) continue;
    const roles = decouper(valeur);
    if (roles.length === 0) {
      anomalies.push(`${variable} : au moins un rôle attendu (liste séparée par des virgules)`);
    } else if (roles.some((role) => !FORME_CODE.test(role))) {
      anomalies.push(`${variable} : nom de rôle invalide (majuscules, chiffres et « _ » uniquement)`);
    }
  }
  for (const variable of Object.values(VARIABLES_REFERENTIELS)) {
    const valeur = lire(env, variable);
    // Vide admis : référentiel ouvert (saisie libre).
    if (valeur === null || valeur === '') continue;
    if (decouper(valeur).some((code) => !FORME_CODE.test(code))) {
      anomalies.push(`${variable} : code invalide (majuscules, chiffres et « _ » uniquement)`);
    }
  }
  for (const etape of ETAPES_A_DELAI) {
    const variable = variableDelai(etape);
    const valeur = lire(env, variable);
    if (valeur !== null && entier(valeur, 1, DELAI_MAX) === null) {
      anomalies.push(`${variable} : nombre entier de jours attendu, de 1 à ${DELAI_MAX}`);
    }
  }
  const intervalle = lire(env, VARIABLE_INTERVALLE);
  if (intervalle !== null && entier(intervalle, 1, INTERVALLE_MAX) === null) {
    anomalies.push(`${VARIABLE_INTERVALLE} : nombre entier de jours attendu, de 1 à ${INTERVALLE_MAX}`);
  }
  return anomalies;
}
