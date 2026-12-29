import type { Acteur } from "./acteur";
import type { PieceJointe } from "@/components/PiecesJointes";

// Miroirs partiels de apps/api/src/finance/recettes/dto/ordres-recettes.dto.ts

export type StatutOrdreRecettes = "BROUILLON" | "EMIS" | "RECOUVRE" | "ANNULE";
export type OrigineRecette = "SUBVENTION_ETAT" | "AUTRE";

export interface ContenuOrdreRecettes {
  objet: string;
  origine: OrigineRecette;
  /** Obligatoire quand l'origine est `AUTRE`. */
  debiteur: string | null;
  /** Francs guinéens, chaîne décimale : jamais un nombre flottant. */
  montant: string;
  exercice: number;
  imputationBudgetaire: string | null;
  observations: string | null;
}

export interface OrdreRecettes extends ContenuOrdreRecettes {
  id: string;
  numero: string | null;
  statut: StatutOrdreRecettes;
  dateRecouvrement: string | null;
  referenceRecouvrement: string | null;
  motifAnnulation: string | null;
  createurId: string;
  version: number;
  updatedAt: string;
}

export interface EvenementOrdreRecettes {
  action: "CREATION" | "MODIFICATION" | "EMISSION" | "RECOUVREMENT" | "ANNULATION";
  motif: string | null;
  details: { apres?: Record<string, unknown> } | null;
  acteurId: string;
  acteur: Acteur;
  createdAt: string;
}

export interface OrdreRecettesDetail extends OrdreRecettes {
  pieces: PieceJointe[];
  historique: EvenementOrdreRecettes[];
}
