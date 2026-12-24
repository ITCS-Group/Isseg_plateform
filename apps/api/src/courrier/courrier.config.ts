/**
 * Registres du Secrétariat central (chantier C-01).
 *
 * Source : entretien Groupe 5B (Secrétariat central) — trois registres
 * (arrivée, départ, actes de la DG), chacun avec son chrono classé par
 * rubriques (notes de service, circulaires, attestations…), numérotés dans
 * l'ordre d'arrivée, séquence remise à zéro chaque année en janvier.
 *
 * HYPOTHÈSES DE PREMIÈRE VERSION, surchargeables sans modifier le code :
 * - `COURRIER_ROLES_ECRITURE` : rôles qui enregistrent, corrigent et annulent
 *   (défaut : SECRETARIAT_CENTRAL) ;
 * - `COURRIER_ROLES_LECTURE` : rôles qui consultent en plus des rôles
 *   d'écriture (défaut : DIRECTEUR_GENERAL). ADMIN n'y figure pas : le
 *   contenu du courrier ne relève pas de l'administration technique ;
 * - `COURRIER_RUBRIQUES` : codes des rubriques du chrono (défaut : les
 *   rubriques citées par le service, complétées de CORRESPONDANCE et AUTRE).
 *   Retirer une rubrique de la liste n'altère pas les courriers déjà
 *   enregistrés : elle n'est simplement plus proposée à la saisie ;
 * - `COURRIER_DIFFUSION_PIECE_OBLIGATOIRE` (C-02) : un acte ne se diffuse
 *   qu'avec au moins un scan joint (défaut : true), la diffusion numérique
 *   remplaçant la transmission physique de la pièce.
 *
 * Même organisation que les autres configurations : `lireConfigCourrier`
 * (`config/configuration.ts`), `listerAnomaliesConfigCourrier`
 * (`config/env.validation.ts`), sans jamais citer une valeur.
 */

export interface ConfigCourrier {
  rolesEcriture: string[];
  rolesLecture: string[];
  rubriques: string[];
  /** Diffusion d'un acte refusée tant qu'aucun scan n'y est joint (C-02). */
  diffusionPieceObligatoire: boolean;
}

export const CONFIG_COURRIER = Symbol('CONFIG_COURRIER');

export const ROLES_ECRITURE_DEFAUT: readonly string[] = Object.freeze(['SECRETARIAT_CENTRAL']);
export const ROLES_LECTURE_DEFAUT: readonly string[] = Object.freeze(['DIRECTEUR_GENERAL']);
export const RUBRIQUES_DEFAUT: readonly string[] = Object.freeze([
  'NOTE_SERVICE',
  'CIRCULAIRE',
  'ORDRE_MISSION',
  'ORDRE_SERVICE',
  'ATTESTATION',
  'CORRESPONDANCE',
  'AUTRE',
]);

const VARIABLES = {
  rolesEcriture: 'COURRIER_ROLES_ECRITURE',
  rolesLecture: 'COURRIER_ROLES_LECTURE',
  rubriques: 'COURRIER_RUBRIQUES',
} as const;

const VARIABLE_PIECE_OBLIGATOIRE = 'COURRIER_DIFFUSION_PIECE_OBLIGATOIRE';

type ListeCourrier = keyof typeof VARIABLES;

const DEFAUTS: Record<ListeCourrier, readonly string[]> = {
  rolesEcriture: ROLES_ECRITURE_DEFAUT,
  rolesLecture: ROLES_LECTURE_DEFAUT,
  rubriques: RUBRIQUES_DEFAUT,
};

/** Rôles et rubriques : majuscules, chiffres et « _ ». */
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

export function lireConfigCourrier(env: Record<string, unknown>): ConfigCourrier {
  const liste = (champ: ListeCourrier): string[] => {
    const valeur = lire(env, VARIABLES[champ]);
    const codes = valeur !== null ? decouper(valeur) : [];
    return codes.length > 0 ? codes : [...DEFAUTS[champ]];
  };
  return {
    rolesEcriture: liste('rolesEcriture'),
    rolesLecture: liste('rolesLecture'),
    rubriques: liste('rubriques'),
    diffusionPieceObligatoire: lire(env, VARIABLE_PIECE_OBLIGATOIRE)?.toLowerCase() !== 'false',
  };
}

/** Anomalies bloquantes, une par variable fautive (vide comprise), sans sa valeur. */
export function listerAnomaliesConfigCourrier(env: Record<string, unknown>): string[] {
  const anomalies: string[] = [];
  for (const variable of Object.values(VARIABLES)) {
    const valeur = lire(env, variable);
    if (valeur === null) continue;
    const codes = decouper(valeur);
    if (codes.length === 0) {
      anomalies.push(`${variable} : au moins un code attendu (liste séparée par des virgules)`);
    } else if (codes.some((code) => !FORME_CODE.test(code))) {
      anomalies.push(`${variable} : code invalide (majuscules, chiffres et « _ » uniquement)`);
    }
  }
  const piece = lire(env, VARIABLE_PIECE_OBLIGATOIRE);
  if (piece !== null && !['true', 'false'].includes(piece.toLowerCase())) {
    anomalies.push(`${VARIABLE_PIECE_OBLIGATOIRE} : true ou false attendu`);
  }
  return anomalies;
}
