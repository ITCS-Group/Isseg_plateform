// Miroirs partiels de apps/api/src/travaux/dto/travaux.dto.ts

import type { LocalResume } from "@/components/LocalPicker";

export type CorpsMetier = "PLOMBERIE" | "ELECTRICITE" | "MACONNERIE" | "AUTRE";

export type StatutTravaux =
  | "SIGNALEE"
  | "CONSTATEE"
  | "DEVIS_A_VALIDER"
  | "DEVIS_VALIDE"
  | "EN_EXECUTION"
  | "TERMINEE"
  | "CLOTUREE"
  | "ANNULEE";

export type StatutDevis = "A_VALIDER" | "VALIDE" | "REFUSE";
export type TypePieceTravaux = "PHOTO" | "DEVIS" | "FACTURE" | "RECU" | "RAPPORT" | "AUTRE";

export interface DemandeTravaux {
  id: string;
  local: LocalResume | null;
  emplacement: string | null;
  corpsMetier: CorpsMetier;
  description: string;
  urgent: boolean;
  statut: StatutTravaux;
  signaleParId: string;
  signalantExterne: string | null;
  constat: string | null;
  constateLe: string | null;
  ouvriers: string[];
  executionLe: string | null;
  rapport: string | null;
  termineLe: string | null;
  clotureLe: string | null;
  motifAnnulation: string | null;
  version: number;
  createdAt: string;
}

export interface DevisTravaux {
  id: string;
  rang: number;
  statut: StatutDevis;
  /** Francs guinéens, chaîne décimale : jamais un nombre flottant. */
  montantTotal: string;
  etabliParId: string;
  soumisLe: string;
  dispenseSeuil: boolean;
  decideLe: string | null;
  motifRefus: string | null;
  lignes: { ordre: number; libelle: string; quantite: string; prixUnitaire: string; montant: string }[];
}

export interface DevisAValider extends DevisTravaux {
  demande: DemandeTravaux;
}

export interface PieceTravaux {
  fichierId: string;
  type: TypePieceTravaux;
  nomOriginal: string;
  taille: number;
  ajouteLe: string;
}

/** Devis vides et photos seulement pour qui n'a fait que signaler. */
export interface DemandeTravauxDetail extends DemandeTravaux {
  devis: DevisTravaux[];
  pieces: PieceTravaux[];
}
