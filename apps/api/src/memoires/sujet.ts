/**
 * Forme comparable d'un sujet : sans accent, casse, ponctuation ni espace
 * superflu. Deux sujets de même forme sont le même sujet.
 */
export function normaliserSujet(sujet: string): string {
  return sujet
    .toLowerCase()
    .replace(/œ/g, 'oe')
    .replace(/æ/g, 'ae')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}
