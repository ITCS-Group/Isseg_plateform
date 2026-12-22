import { TypeAbonne } from '@prisma/client';

/** Niveaux L1/L2 → ETUDIANT_L1_L2, tout le reste (L3, M1, M2, …) → ETUDIANT_L3_M2. */
export function typeAbonneFromNiveau(niveau: string): TypeAbonne {
  const normalise = niveau.trim().toUpperCase();
  return normalise === 'L1' || normalise === 'L2'
    ? TypeAbonne.ETUDIANT_L1_L2
    : TypeAbonne.ETUDIANT_L3_M2;
}
