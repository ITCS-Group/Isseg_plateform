/**
 * Format des numéros de documents (chantier B-06a) — fonctions pures.
 *
 * HYPOTHÈSE V1 (non sourcée, à confirmer avec la Scolarité et le Secrétariat
 * central) : `<préfixe>-<année>-<séquence>`, la séquence étant complétée par
 * des zéros à gauche sur `chiffres` positions (ex. `RN-2026-00042`). Le
 * préfixe et le nombre de chiffres sont des paramètres de chaque registre
 * (`RegistreNumerotation`), jamais des constantes du code.
 *
 * La séquence n'est jamais tronquée : au-delà de `10^chiffres - 1`, le numéro
 * s'allonge simplement d'un chiffre (`RN-2026-100000`), il reste unique.
 */

/**
 * Année civile d'une date, en UTC. Conakry est à UTC+0 sans heure d'été :
 * l'année UTC est l'année locale, la remise à 1 de la séquence a lieu le
 * 1er janvier à 00:00 heure de Conakry.
 */
export function anneeCivile(date: Date): number {
  return date.getUTCFullYear();
}

export function formaterNumero(
  prefixe: string,
  annee: number,
  sequence: number,
  chiffres: number,
): string {
  if (!Number.isInteger(sequence) || sequence < 1) {
    throw new Error(`Séquence invalide : ${sequence}`);
  }
  return `${prefixe}-${annee}-${String(sequence).padStart(chiffres, '0')}`;
}
