// Miroirs partiels de apps/api/src/courrier/projets-actes/projets-actes.dto.ts

export type StatutProjetActe = "BROUILLON" | "SOUMIS" | "RENVOYE" | "SIGNE" | "ABANDONNE";

export type ActionProjetActe =
  | "CREATION"
  | "REVISION"
  | "SOUMISSION"
  | "RENVOI"
  | "SIGNATURE"
  | "ABANDON";

/** Ce que porte chaque révision. */
export interface TexteProjetActe {
  /** Code parmi COURRIER_RUBRIQUES (configuration de l'API). */
  rubrique: string;
  objet: string;
  corps: string;
}

export interface ProjetActe {
  id: string;
  rubrique: string;
  objet: string;
  statut: StatutProjetActe;
  redacteurId: string;
  revisionCourante: number;
  soumisLe: string | null;
  motifRenvoi: string | null;
  signeLe: string | null;
  /** Acte créé au registre par la signature, et son numéro. */
  courrierId: string | null;
  numeroActe: string | null;
  motifAbandon: string | null;
  /** Verrou optimiste, à renvoyer avec chaque action. */
  version: number;
  createdAt: string;
  updatedAt: string;
}

export interface RevisionResume {
  numero: number;
  auteurId: string;
  createdAt: string;
}

export interface RevisionProjetActe extends RevisionResume, TexteProjetActe {}

export interface ProjetActeDetail extends ProjetActe {
  /** Texte de la révision courante. */
  corps: string;
  revisions: RevisionResume[];
  historique: { action: ActionProjetActe; revision: number; motif: string | null; createdAt: string }[];
}

/** Texte de départ d'un projet : `{{objet}}` y est remplacé par l'objet. */
export interface ContenuModele {
  rubrique: string;
  libelle: string;
  corps: string;
}

export interface ModeleActe extends ContenuModele {
  id: string;
  /** Unique, choisi à la création, puis immuable. */
  code: string;
  /** `false` : n'est plus proposé. Un modèle ne se supprime pas. */
  actif: boolean;
  /** Verrou optimiste, à renvoyer avec chaque modification. */
  version: number;
}
