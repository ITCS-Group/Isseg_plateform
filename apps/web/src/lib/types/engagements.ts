// Miroirs partiels de apps/api/src/finance/{engagements,types-depense}/dto

import type { Acteur } from "./acteur";

export type StatutEngagement =
  | "BROUILLON"
  | "SOUMIS_CONTROLE"
  | "VISE"
  | "SIGNE"
  | "PRIS_EN_CHARGE"
  | "REJETE"
  | "ANNULE";

export type ActionEngagement =
  | "CREATION"
  | "MODIFICATION"
  | "TRANSMISSION"
  | "VISA"
  | "SIGNATURE"
  | "PRISE_EN_CHARGE"
  | "REJET"
  | "ANNULATION";

export type DecisionEngagement = "APPROUVE" | "REJETE";

/** Champs saisis par la DAF ; `null` efface une valeur facultative. */
export interface ContenuEngagement {
  objet: string;
  beneficiaire: string;
  /** Francs guinéens, chaîne décimale : jamais un nombre flottant. */
  montant: string;
  imputationBudgetaire: string | null;
  observations: string | null;
  typeDepenseId: string | null;
}

// Miroir partiel de EngagementResponseDto
export interface Engagement extends ContenuEngagement {
  id: string;
  /** Attribué à la première transmission. */
  numero: string | null;
  statut: StatutEngagement;
  motifRejet: string | null;
  createurId: string;
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface PieceEngagement {
  fichierId: string;
  nomOriginal: string;
  taille: number;
  /** `null` : pièce complémentaire. */
  pieceExigeeId: string | null;
  ajouteParId: string;
  ajouteLe: string;
}

export interface PieceExigeeEtat {
  id: string;
  libelle: string;
  obligatoire: boolean;
  fournie: boolean;
}

export interface EvenementEngagement {
  id: string;
  action: ActionEngagement;
  statutAvant: StatutEngagement | null;
  motif: string | null;
  /** Modification : champs changés, ou rattachement d'une pièce (`operation`). */
  details: {
    operation?: string;
    avant?: Record<string, string | null> | string | null;
    apres?: Record<string, string | null> | string | null;
  } | null;
  acteurId: string;
  acteur: Acteur;
  createdAt: string;
}

// Miroir partiel de EngagementDetailDto
export interface EngagementDetail extends Engagement {
  pieces: PieceEngagement[];
  historique: EvenementEngagement[];
  completude: {
    typeDepense: { id: string; libelle: string } | null;
    complet: boolean;
    piecesExigees: PieceExigeeEtat[];
  };
}

// Miroir partiel de TypeDepenseResponseDto — GET /types-depense
export interface TypeDepense {
  id: string;
  code: string;
  libelle: string;
  description: string | null;
  ordre: number;
  actif: boolean;
  /** Désactivées comprises. */
  piecesExigees: PieceExigee[];
}

export interface PieceExigee {
  id: string;
  typeDepenseId: string;
  code: string;
  libelle: string;
  description: string | null;
  obligatoire: boolean;
  ordre: number;
  actif: boolean;
}
