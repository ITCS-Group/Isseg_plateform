import type { SessionNotes, TypeEpreuve } from "./notes-etudiant";

// Miroir partiel de apps/api/src/pedagogie/correction-notes/dto. Les dates JSON arrivent en `string`.

export type StatutCorrection = "EN_ATTENTE" | "APPROUVEE" | "REFUSEE";

/** GET /corrections-notes, GET /corrections-notes/:id, et réponse d'une demande ou d'une décision. */
export interface CorrectionNotes {
  id: string;
  lotId: string;
  coursCode: string;
  coursTitre: string;
  classeLibelle: string;
  anneeLibelle: string;
  session: SessionNotes;
  demandeurId: string;
  demandeurNom: string;
  demandeurPrenom: string;
  motif: string;
  /** Réclamation fondée que l'approbation solde. */
  reclamationId: string | null;
  statut: StatutCorrection;
  /** Verrou optimiste, renvoyé avec la décision. */
  version: number;
  decideurNom: string | null;
  decideurPrenom: string | null;
  motifDecision: string | null;
  decideLe: string | null;
  /** Version rectificative créée par l'approbation. */
  numeroRectificatif: number | null;
  createdAt: string;
  lignes: {
    noteEtudiantId: string;
    matricule: string | null;
    nom: string;
    prenom: string;
    epreuveType: TypeEpreuve;
    ancienneValeur: number;
    nouvelleValeur: number;
  }[];
}
