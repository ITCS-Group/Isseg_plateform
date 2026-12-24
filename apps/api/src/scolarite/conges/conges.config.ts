/**
 * Congés académiques (chantier S-06).
 *
 * Sources : analyse des entretiens (§ 4.2, domaines absents du plan) —
 * « congés académiques : décision du DG, durée de 1 an au plus, pièces
 * exigées selon le motif » ; plan backend (S-06) : demande motivée (maladie,
 * voyage, double inscription, accident) avec pièces, avis de la Scolarité,
 * décision du DG. L'instruction passe par le circuit `CONGE_ACADEMIQUE`
 * (C-04), dont les rôles et délais se règlent par `CIRCUIT_CONGE_ACADEMIQUE_*`.
 *
 * HYPOTHÈSES DE PREMIÈRE VERSION, surchargeables sans modifier le code :
 * - `CONGE_ROLES_SAISIE` : rôles qui constituent la demande pour l'étudiant,
 *   joignent les pièces, la soumettent ou l'annulent (défaut : SCOLARITE) ;
 *   l'étudiant ne dépose rien lui-même en V1 ;
 * - `CONGE_ROLES_LECTURE` : rôles qui consultent toutes les demandes
 *   (défaut : ADMIN, SCOLARITE, DGA_ETUDES, DIRECTEUR_GENERAL) ; l'étudiant
 *   consulte les siennes ;
 * - `CONGE_MOTIFS` : codes des motifs admis (défaut : MALADIE, VOYAGE,
 *   DOUBLE_INSCRIPTION, ACCIDENT) ;
 * - `CONGE_DUREE_MAX_JOURS` : durée maximale, bornes incluses (défaut 365 :
 *   « un an au plus ») ;
 * - `CONGE_PIECE_OBLIGATOIRE` : au moins une pièce avant la soumission
 *   (défaut true). La liste des pièces attendues par motif reste à établir
 *   avec la Scolarité.
 *
 * Même organisation que les autres configurations : `lireConfigConges`
 * (`config/configuration.ts`), `listerAnomaliesConfigConges`
 * (`config/env.validation.ts`), sans jamais citer une valeur.
 */

export interface ConfigConges {
  rolesSaisie: string[];
  rolesLecture: string[];
  motifs: string[];
  dureeMaxJours: number;
  pieceObligatoire: boolean;
}

export const CONFIG_CONGES = Symbol('CONFIG_CONGES');

const VARIABLES = {
  rolesSaisie: 'CONGE_ROLES_SAISIE',
  rolesLecture: 'CONGE_ROLES_LECTURE',
  motifs: 'CONGE_MOTIFS',
  dureeMaxJours: 'CONGE_DUREE_MAX_JOURS',
  pieceObligatoire: 'CONGE_PIECE_OBLIGATOIRE',
} as const satisfies Record<keyof ConfigConges, string>;

type ChampListe = 'rolesSaisie' | 'rolesLecture' | 'motifs';

export const DEFAUTS_CONGES: Readonly<Record<ChampListe, readonly string[]>> & {
  dureeMaxJours: number;
  pieceObligatoire: boolean;
} = Object.freeze({
  rolesSaisie: Object.freeze(['SCOLARITE']),
  rolesLecture: Object.freeze(['ADMIN', 'SCOLARITE', 'DGA_ETUDES', 'DIRECTEUR_GENERAL']),
  motifs: Object.freeze(['MALADIE', 'VOYAGE', 'DOUBLE_INSCRIPTION', 'ACCIDENT']),
  dureeMaxJours: 365,
  pieceObligatoire: true,
});

/** Bornes admises pour la durée maximale (deux ans au plus). */
export const DUREE_MAX_BORNES = { min: 1, max: 730 } as const;

const FORME_CODE = /^[A-Z][A-Z0-9_]*$/;
const VRAI = ['true', '1', 'oui'];
const FAUX = ['false', '0', 'non'];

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

function entier(valeur: string): number | null {
  return /^\d+$/.test(valeur) ? Number(valeur) : null;
}

export function lireConfigConges(env: Record<string, unknown>): ConfigConges {
  const liste = (champ: ChampListe): string[] => {
    const valeur = lire(env, VARIABLES[champ]);
    const codes = valeur !== null ? decouper(valeur) : [];
    return codes.length > 0 ? codes : [...DEFAUTS_CONGES[champ]];
  };
  const duree = entier(lire(env, VARIABLES.dureeMaxJours) ?? '');
  const piece = (lire(env, VARIABLES.pieceObligatoire) ?? '').toLowerCase();
  return {
    rolesSaisie: liste('rolesSaisie'),
    rolesLecture: liste('rolesLecture'),
    motifs: liste('motifs'),
    dureeMaxJours:
      duree !== null && duree >= DUREE_MAX_BORNES.min && duree <= DUREE_MAX_BORNES.max
        ? duree
        : DEFAUTS_CONGES.dureeMaxJours,
    pieceObligatoire: !FAUX.includes(piece),
  };
}

/** Anomalies bloquantes, une par variable fautive (vide comprise), sans sa valeur. */
export function listerAnomaliesConfigConges(env: Record<string, unknown>): string[] {
  const anomalies: string[] = [];
  for (const champ of ['rolesSaisie', 'rolesLecture', 'motifs'] as const) {
    const variable = VARIABLES[champ];
    const valeur = lire(env, variable);
    if (valeur === null) continue;
    const codes = decouper(valeur);
    if (codes.length === 0) {
      anomalies.push(`${variable} : au moins une valeur attendue (liste séparée par des virgules)`);
    } else if (codes.some((code) => !FORME_CODE.test(code))) {
      anomalies.push(`${variable} : code invalide (majuscules, chiffres et « _ » uniquement)`);
    }
  }
  const duree = lire(env, VARIABLES.dureeMaxJours);
  if (duree !== null) {
    const n = entier(duree);
    if (n === null || n < DUREE_MAX_BORNES.min || n > DUREE_MAX_BORNES.max) {
      anomalies.push(
        `${VARIABLES.dureeMaxJours} : entier attendu entre ${DUREE_MAX_BORNES.min} et ${DUREE_MAX_BORNES.max}`,
      );
    }
  }
  const piece = lire(env, VARIABLES.pieceObligatoire);
  if (piece !== null && piece !== '' && ![...VRAI, ...FAUX].includes(piece.toLowerCase())) {
    anomalies.push(`${VARIABLES.pieceObligatoire} : valeur attendue true ou false`);
  }
  return anomalies;
}
