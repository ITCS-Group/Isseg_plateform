// Miroirs partiels de apps/api/src/scolarite/signalements/dto/signalements.dto.ts

export type TypeSignalement = "ETAT_CIVIL" | "BOURSE";
export type StatutSignalement = "OUVERT" | "TRANSMIS" | "CLOS";

export interface Signalement {
  id: string;
  type: TypeSignalement;
  /** Code du champ d'état civil ; null pour une bourse. */
  champ: string | null;
  statut: StatutSignalement;
  parEtudiant: boolean;
  transmisLe: string | null;
  transmisA: string | null;
  closLe: string | null;
  createdAt: string;
}

export interface SignalementDetail extends Signalement {
  valeurConstatee: string | null;
  valeurAttendue: string | null;
  description: string;
  motifCloture: string | null;
}

/** Corps de POST /signalements-scolarite/mes-signalements. */
export type NouveauSignalement =
  | { type: "BOURSE"; description: string }
  | { type: "ETAT_CIVIL"; description: string; champ: string; valeurConstatee: string; valeurAttendue: string };
