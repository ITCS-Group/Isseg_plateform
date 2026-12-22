/**
 * Encodage des paramètres du protocole REST de Moodle.
 *
 * Moodle n'accepte pas de JSON en entrée : les structures (tableaux d'objets,
 * objets imbriqués) sont aplaties en clés à crochets, au format des
 * formulaires PHP :
 *
 *   { users: [{ username: 'a', firstname: 'B' }] }
 *   → users[0][username]=a & users[0][firstname]=B
 *
 * Les booléens deviennent 1 / 0 (PARAM_BOOL de Moodle) ; les valeurs
 * `undefined` et `null` sont omises (paramètre optionnel non transmis).
 */

export type MoodleScalar = string | number | boolean;
export type MoodleParamValue =
  | MoodleScalar
  | null
  | undefined
  | MoodleParamValue[]
  | { [cle: string]: MoodleParamValue };
export type MoodleParams = Record<string, MoodleParamValue>;

function aplatir(prefixe: string, valeur: MoodleParamValue, sortie: [string, string][]): void {
  if (valeur === undefined || valeur === null) return;
  if (Array.isArray(valeur)) {
    valeur.forEach((element, index) => aplatir(`${prefixe}[${index}]`, element, sortie));
    return;
  }
  if (typeof valeur === 'object') {
    for (const [cle, sousValeur] of Object.entries(valeur)) {
      aplatir(`${prefixe}[${cle}]`, sousValeur, sortie);
    }
    return;
  }
  if (typeof valeur === 'boolean') {
    sortie.push([prefixe, valeur ? '1' : '0']);
    return;
  }
  sortie.push([prefixe, String(valeur)]);
}

/** Aplatit les paramètres en paires clé/valeur, dans l'ordre de déclaration. */
export function encodeMoodleParams(params: MoodleParams): [string, string][] {
  const sortie: [string, string][] = [];
  for (const [cle, valeur] of Object.entries(params)) {
    aplatir(cle, valeur, sortie);
  }
  return sortie;
}
