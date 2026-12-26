import type { StatutDocumentGenere } from "./documents-etudiant";

// Miroirs partiels de apps/api/src/documents/dto/document.dto.ts

/** GET /documents */
export interface DocumentGenere {
  id: string;
  numero: string;
  /** Code du registre. */
  registre: string;
  modele: string;
  statut: StatutDocumentGenere;
  demandeurId: string;
  motifEchec: string | null;
  fichierId: string | null;
  demandeLe: string;
  genereLe: string | null;
  revoqueLe: string | null;
  motifRevocation: string | null;
}

/** GET /documents/:id */
export interface DocumentGenereDetail extends DocumentGenere {
  jetonVerification: string;
}

/** GET /documents/verification/:jeton (public) */
export interface VerificationDocument {
  numero: string;
  /** Libellé du registre. */
  type: string;
  date: string;
  sha256: string | null;
  valide: boolean;
  revoqueLe: string | null;
}
