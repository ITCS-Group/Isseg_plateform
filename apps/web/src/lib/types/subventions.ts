// Miroirs partiels de apps/api/src/finance/recettes/dto/subventions.dto.ts

export type EtatSubvention = "A_VENIR" | "PARTIEL" | "EN_RETARD" | "RECU";

/** Montants en francs guinéens, chaînes décimales : jamais des nombres flottants. */
export interface Subvention {
  id: string;
  exercice: number;
  trimestre: number;
  montantAttendu: string;
  montantRecu: string;
  /** Attendu − reçu ; négatif si l'État a versé davantage. */
  ecart: string;
  dateEcheance: string;
  etat: EtatSubvention;
  joursRetard: number;
  observations: string | null;
  derniereAlerteLe: string | null;
  version: number;
}

export interface ReceptionSubvention {
  id: string;
  dateReception: string;
  montant: string;
  ordreRecettesId: string | null;
  reference: string | null;
  observations: string | null;
  annuleeLe: string | null;
  motifAnnulation: string | null;
}

export interface SubventionDetail extends Subvention {
  receptions: ReceptionSubvention[];
}

export interface SuiviExercice {
  exercice: number;
  /** `subvention` nulle : aucun montant attendu saisi. */
  trimestres: { trimestre: number; subvention: Subvention | null }[];
  totalAttendu: string;
  totalRecu: string;
  totalEcart: string;
}

/** Champs utiles d'un ordre de recettes auquel rattacher un versement. */
export interface OrdreRattachable {
  id: string;
  numero: string | null;
  objet: string;
  statut: "BROUILLON" | "EMIS" | "RECOUVRE" | "ANNULE";
}
