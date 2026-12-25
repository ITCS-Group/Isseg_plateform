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

/** Ligne de GET /signalements-scolarite, réservé à la Scolarité et à l'administration. */
export interface SignalementScolarite extends Signalement {
  etudiant: { id: string; matricule: string | null; nom: string; prenom: string };
  /** Verrou optimiste, renvoyé avec chaque action. */
  version: number;
}

/** GET /signalements-scolarite/:id, lu par la Scolarité. */
export interface SignalementScolariteDetail extends SignalementScolarite, SignalementDetail {
  commentaireTransmission: string | null;
}

/** Contenu de POST /signalements-scolarite/mes-signalements, et de POST /signalements-scolarite avec le matricule. */
export type NouveauSignalement =
  | { type: "BOURSE"; description: string }
  | { type: "ETAT_CIVIL"; description: string; champ: string; valeurConstatee: string; valeurAttendue: string };
