/**
 * Import des exports Parcoursup (chantier S-02).
 *
 * Source : diagnostic (exports du ministère jugés incomplets, aucune API) et
 * REGLES_IMPLEMENTATION § 3 règles 3 et 4 — import par fichier, validé par la
 * Scolarité avant toute création, idempotent, avec rapport de réconciliation.
 *
 * Le FORMAT de l'export n'est pas connu (décision D-05) : aucun en-tête
 * n'est donc figé. HYPOTHÈSES DE PREMIÈRE VERSION, surchargeables :
 * - `PARCOURSUP_COLONNE_<CHAMP>` : en-têtes acceptés pour une donnée, séparés
 *   par « | », comparés sans majuscules, accents, espaces ni ponctuation ;
 * - `PARCOURSUP_IMPORT_LIGNES_MAX`, `PARCOURSUP_IMPORT_TAILLE_MAX_KO` : bornes
 *   d'un fichier ;
 * - `PARCOURSUP_IMPORT_LOT` : lignes appliquées par requête après validation,
 *   pour des requêtes courtes sur un réseau instable.
 */

export const CHAMPS_IMPORT = [
  'ine',
  'nom',
  'prenom',
  'email',
  'dateNaissance',
  'telephone',
  'classe',
] as const;
export type ChampImport = (typeof CHAMPS_IMPORT)[number];

/**
 * Sans ces données, ni le rapprochement (INE) ni la fiche étudiant ne sont
 * possibles : la colonne doit exister, et la valeur être présente à chaque ligne.
 */
export const CHAMPS_OBLIGATOIRES: readonly ChampImport[] = [
  'ine',
  'nom',
  'prenom',
  'email',
  'dateNaissance',
];

export interface ConfigImportParcoursup {
  colonnes: Record<ChampImport, string[]>;
  lignesMax: number;
  tailleMaxOctets: number;
  tailleLot: number;
}

export const CONFIG_IMPORT_PARCOURSUP = Symbol('CONFIG_IMPORT_PARCOURSUP');

const COLONNES: Record<ChampImport, { variable: string; defaut: string }> = {
  ine: {
    variable: 'PARCOURSUP_COLONNE_INE',
    defaut: 'INE|Identifiant national étudiant|Numéro INE',
  },
  nom: { variable: 'PARCOURSUP_COLONNE_NOM', defaut: 'Nom|Nom de famille' },
  prenom: { variable: 'PARCOURSUP_COLONNE_PRENOM', defaut: 'Prénom|Prénoms' },
  email: { variable: 'PARCOURSUP_COLONNE_EMAIL', defaut: 'E-mail|Adresse e-mail|Courriel' },
  dateNaissance: {
    variable: 'PARCOURSUP_COLONNE_DATE_NAISSANCE',
    defaut: 'Date de naissance|Né le|Date naissance',
  },
  telephone: {
    variable: 'PARCOURSUP_COLONNE_TELEPHONE',
    defaut: 'Téléphone|Tél|Numéro de téléphone',
  },
  classe: { variable: 'PARCOURSUP_COLONNE_CLASSE', defaut: 'Classe|Code classe' },
};

const NOMBRES = {
  lignesMax: { variable: 'PARCOURSUP_IMPORT_LIGNES_MAX', defaut: 5000, max: 20_000 },
  tailleMaxKo: { variable: 'PARCOURSUP_IMPORT_TAILLE_MAX_KO', defaut: 2048, max: 10_240 },
  tailleLot: { variable: 'PARCOURSUP_IMPORT_LOT', defaut: 50, max: 500 },
} as const;

/** Majuscules, accents, espaces et ponctuation retirés : « Prénom(s) » → « prenoms ». */
export function normaliserTexte(valeur: string): string {
  return valeur
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '');
}

function lire(env: Record<string, unknown>, cle: string): string | null {
  const valeur = env[cle];
  if (typeof valeur === 'number') return String(valeur);
  return typeof valeur === 'string' ? valeur.trim() : null;
}

function decouper(valeur: string): string[] {
  return valeur
    .split('|')
    .map((entete) => entete.trim())
    .filter((entete) => normaliserTexte(entete) !== '');
}

function entier(valeur: string | null, max: number): number | null {
  if (valeur === null || !/^\d+$/.test(valeur)) return null;
  const nombre = Number(valeur);
  return nombre >= 1 && nombre <= max ? nombre : null;
}

function lireColonnes(env: Record<string, unknown>): Record<ChampImport, string[]> {
  return Object.fromEntries(
    CHAMPS_IMPORT.map((champ) => {
      const { variable, defaut } = COLONNES[champ];
      const choisies = decouper(lire(env, variable) ?? '');
      return [champ, choisies.length > 0 ? choisies : decouper(defaut)];
    }),
  ) as Record<ChampImport, string[]>;
}

export function lireConfigImportParcoursup(env: Record<string, unknown>): ConfigImportParcoursup {
  const nombre = (cle: keyof typeof NOMBRES): number =>
    entier(lire(env, NOMBRES[cle].variable), NOMBRES[cle].max) ?? NOMBRES[cle].defaut;
  return {
    colonnes: lireColonnes(env),
    lignesMax: nombre('lignesMax'),
    tailleMaxOctets: nombre('tailleMaxKo') * 1024,
    tailleLot: nombre('tailleLot'),
  };
}

/** Anomalies bloquantes, sans jamais citer une valeur. */
export function listerAnomaliesConfigImportParcoursup(env: Record<string, unknown>): string[] {
  const anomalies: string[] = [];

  for (const { variable } of Object.values(COLONNES)) {
    const valeur = lire(env, variable);
    if (valeur !== null && decouper(valeur).length === 0) {
      anomalies.push(`${variable} : au moins un en-tête attendu (liste séparée par « | »)`);
    }
  }

  // Un même en-tête pour deux données rendrait l'import ambigu.
  const colonnes = lireColonnes(env);
  const dejaVu = new Map<string, ChampImport>();
  for (const champ of CHAMPS_IMPORT) {
    for (const entete of new Set(colonnes[champ].map(normaliserTexte))) {
      const autre = dejaVu.get(entete);
      if (autre) {
        anomalies.push(
          `${COLONNES[champ].variable} : un en-tête est déjà accepté par ${COLONNES[autre].variable}`,
        );
      } else {
        dejaVu.set(entete, champ);
      }
    }
  }

  for (const { variable, max } of Object.values(NOMBRES)) {
    const valeur = lire(env, variable);
    if (valeur !== null && entier(valeur, max) === null) {
      anomalies.push(`${variable} : nombre entier de 1 à ${max} attendu`);
    }
  }
  return anomalies;
}
