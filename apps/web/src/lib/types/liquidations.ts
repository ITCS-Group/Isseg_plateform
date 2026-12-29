import type { Acteur } from "./acteur";
import type { StatutDocumentGenere } from "./documents-etudiant";

// Miroirs partiels de apps/api/src/finance/liquidations/dto/liquidations.dto.ts

export type StatutMandat = "EN_PREPARATION" | "PRET_A_PAYER" | "PAYE" | "ANNULE";

export interface Mandat {
  statut: StatutMandat;
  referencePaiement: string | null;
  datePaiement: string | null;
  motifAnnulation: string | null;
  /** Exigée par chaque action sur le mandat. */
  version: number;
}

export interface Liquidation {
  id: string;
  numero: string;
  engagementId: string;
  engagement: { id: string; numero: string | null; objet: string; beneficiaire: string };
  /** Francs guinéens, chaîne décimale : jamais un nombre flottant. */
  montant: string;
  observations: string | null;
  createurId: string;
  createdAt: string;
  mandat: Mandat;
}

export interface EvenementMandat {
  action: "CREATION" | "PRET_A_PAYER" | "PAIEMENT" | "ANNULATION";
  motif: string | null;
  createdAt: string;
  acteur: Acteur;
}

export interface LiquidationDetail extends Liquidation {
  situation: { montantEngage: string; montantLiquide: string; resteALiquider: string };
  historique: EvenementMandat[];
  /** PDF du bon ; `null` pour une liquidation antérieure à son édition. */
  bon: { statut: StatutDocumentGenere; fichierId: string | null; revoqueLe: string | null } | null;
}
