import { StatutCandidature } from '@prisma/client';

/** Statuts depuis lesquels chaque étape est possible. */
export const DEPARTS = {
  MODIFICATION: ['DEPOSEE', 'IRRECEVABLE'],
  RECEVABLE: ['DEPOSEE', 'IRRECEVABLE'],
  IRRECEVABLE: ['DEPOSEE'],
  NOTES: ['RECEVABLE'],
  DECISION: ['RECEVABLE', 'LISTE_ATTENTE'],
  RETRAIT: ['DEPOSEE', 'RECEVABLE', 'ADMISE', 'LISTE_ATTENTE'],
} as const satisfies Record<string, readonly StatutCandidature[]>;

export type Etape = keyof typeof DEPARTS;

/**
 * Moyenne sur 10, arrondie au centième INFÉRIEUR : 4,996 s'affiche 4,99 et
 * n'atteint pas 5. Calcul en centièmes entiers, sans erreur de virgule.
 */
export function calculerMoyenne(ecrit: number, oral: number, poidsEcrit: number): number {
  const centiemes = Math.round(ecrit * 100) * poidsEcrit + Math.round(oral * 100) * (100 - poidsEcrit);
  return Math.floor(centiemes / 100) / 100;
}

/** Même personne : nom et prénom sans accent, casse ni ponctuation, et date de naissance. */
export function cleCandidat(nom: string, prenom: string, dateNaissance: string): string {
  const forme = `${nom} ${prenom}`
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
  return `${forme}|${dateNaissance}`;
}
