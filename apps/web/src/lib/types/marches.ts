// Miroirs partiels de apps/api/src/finance/marches/dto/marches.dto.ts

import type { Acteur } from "./acteur";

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

export interface Marche {
  id: string;
  ligneId: string;
  ligne: { numeroLigne: number; typeMarche: string; modePassation: string; montantEstime: string; exercice: number };
  reference: string | null;
  objet: string;
  statut: StatutMarche;
  /** Échéance interne de l'étape en cours ; nulle une fois le marché terminé. */
  echeanceEtape: string | null;
  enRetard: boolean;
  joursRetard: number;
  titulaire: string | null;
  montantAttribue: string | null;
  dateAttribution: string | null;
  dateReception: string | null;
  motifCloture: string | null;
  version: number;
}

export interface EtapeMarche {
  statutAvant: StatutMarche | null;
  statutApres: StatutMarche;
  motif: string | null;
  details: { observations?: string } | null;
  acteur: Acteur;
  createdAt: string;
}

export interface MarcheDetail extends Marche {
  historique: EtapeMarche[];
  liquidations: { id: string; numero: string; montant: string }[];
}
