// Miroirs partiels de apps/api/src/finance/marches/dto/marches.dto.ts

export type StatutMarche =
  | "PLANIFIE"
  | "EN_PASSATION"
  | "ATTRIBUE"
  | "EN_EXECUTION"
  | "CONTROLE"
  | "LIQUIDE"
  | "INFRUCTUEUX"
  | "ANNULE";

export interface PlanPassation {
  id: string;
  exercice: number;
  intitule: string;
  observations: string | null;
  version: number;
}

export interface PlanPassationDetail extends PlanPassation {
  nombreLignes: number;
  montantEstimeTotal: string;
}

/** Champs saisis d'un marché prévu. Dates AAAA-MM-JJ. */
export interface ContenuLigne {
  objet: string;
  typeMarche: string;
  modePassation: string;
  /** Francs guinéens, chaîne décimale : jamais un nombre flottant. */
  montantEstime: string;
  dateLancementPrevue: string | null;
  dateAttributionPrevue: string | null;
  dateFinPrevue: string | null;
  observations: string | null;
}

export interface LignePlan extends ContenuLigne {
  id: string;
  numeroLigne: number;
  version: number;
  /** Dernier marché ouvert pour cette ligne. */
  marche: { id: string; statut: StatutMarche } | null;
}
