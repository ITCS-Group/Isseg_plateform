// Miroirs partiels de apps/api/src/scolarite/conges/dto/conges.dto.ts

/** L'API ne montre jamais les brouillons à l'étudiant. */
export type StatutConge = "EN_INSTRUCTION" | "ACCORDE" | "REFUSE" | "ANNULE";

export interface Conge {
  id: string;
  /** Code parmi CONGE_MOTIFS (configuration de l'API). */
  motif: string;
  justification: string;
  /** Dates seules, AAAA-MM-JJ. */
  dateDebut: string;
  dateFin: string;
  dureeJours: number;
  statut: StatutConge;
  soumisLe: string | null;
  decideLe: string | null;
  commentaireDecision: string | null;
  annuleLe: string | null;
  motifAnnulation: string | null;
  createdAt: string;
}

export interface PieceConge {
  fichierId: string;
  nomOriginal: string;
  taille: number;
  ajouteLe: string;
}

export interface CongeDetail extends Conge {
  pieces: PieceConge[];
  circuit: { etapeEnCours: string | null } | null;
}
