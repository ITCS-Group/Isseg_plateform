/**
 * Comparaison d'un diplôme présenté avec le diplôme délivré (S-08), sans accès
 * à la base. Les données délivrées sont celles figées à l'élaboration (S-05),
 * jamais l'état actuel de la fiche de l'étudiant.
 */

/** Champs comparés, dans l'ordre d'affichage. */
export const CHAMPS_COMPARES = [
  'numero',
  'nom',
  'prenom',
  'dateNaissance',
  'intitule',
  'mention',
  'anneeUniversitaire',
] as const;
export type ChampCompare = (typeof CHAMPS_COMPARES)[number];

export type ValeursDiplome = Record<ChampCompare, string | null>;

export interface EcartChamp {
  champ: ChampCompare;
  presente: string | null;
  delivre: string | null;
  /** `null` : valeur non relevée sur le diplôme présenté, rien à comparer. */
  concorde: boolean | null;
}

/**
 * Forme comparable : sans accents, casse, ponctuation ni espaces multiples.
 * « Mamadou  Saïdou » et « MAMADOU SAIDOU » concordent ; une lettre changée,
 * non.
 */
export function normaliser(valeur: string): string {
  return valeur
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim();
}

export function comparer(presente: ValeursDiplome, delivre: ValeursDiplome): EcartChamp[] {
  return CHAMPS_COMPARES.map((champ) => {
    const lu = presente[champ];
    const reference = delivre[champ];
    return {
      champ,
      presente: lu,
      delivre: reference,
      concorde: lu === null ? null : reference !== null && normaliser(lu) === normaliser(reference),
    };
  });
}

/** Champs qui diffèrent (les valeurs non relevées n'en font pas partie). */
export function champsDivergents(ecarts: readonly EcartChamp[]): ChampCompare[] {
  return ecarts.filter((e) => e.concorde === false).map((e) => e.champ);
}

/** Valeurs délivrées, lues dans les données figées du diplôme (S-05). */
export function valeursDelivrees(numero: string | null, donnees: unknown): ValeursDiplome {
  const racine = objet(donnees);
  const etudiant = objet(racine.etudiant);
  return {
    numero,
    nom: texte(etudiant.nom),
    prenom: texte(etudiant.prenom),
    dateNaissance: texte(etudiant.dateNaissance),
    intitule: texte(racine.intitule),
    mention: texte(racine.mention),
    anneeUniversitaire: texte(racine.anneeUniversitaire),
  };
}

function objet(valeur: unknown): Record<string, unknown> {
  return typeof valeur === 'object' && valeur !== null ? (valeur as Record<string, unknown>) : {};
}

function texte(valeur: unknown): string | null {
  return typeof valeur === 'string' && valeur.trim() !== '' ? valeur : null;
}
