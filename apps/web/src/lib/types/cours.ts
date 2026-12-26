// Miroirs de apps/api/src/pedagogie/cours-scenarises/dto.

export type StatutCours = "EN_ATTENTE" | "A_REVISER" | "APPROUVE" | "REJETE";

/** Ligne de GET /cours-scenarises. */
export interface Cours {
  id: string;
  codeCours: string;
  titre: string;
  statutValidation: StatutCours;
  /** Verrou optimiste, renvoyé avec chaque écriture. */
  version: number;
  enseignant: { id: string; nom: string; prenom: string };
  nombreClasses: number;
  updatedAt: string;
}

/** GET /cours-scenarises/:id. */
export interface DetailCours extends Cours {
  description: string;
  objectifsPedagogiques: string;
  /** De la plus ancienne à la plus récente. */
  decisions: {
    decision: StatutCours;
    motif: string | null;
    dateDecision: string;
    decideurNom: string;
    decideurPrenom: string;
  }[];
  /** Le compte peut modifier ce cours dans son état actuel. */
  modifiable: boolean;
  /** Le compte peut décider de ce cours dans son état actuel. */
  decidable: boolean;
}

/** Champs saisis ; sans `enseignantId`, le titulaire est l'appelant ou reste inchangé. */
export interface ContenuCours {
  codeCours: string;
  titre: string;
  description: string;
  objectifsPedagogiques: string;
  enseignantId?: string;
}

/** Ligne de GET /cours-classes, vue depuis le cours. */
export interface ClasseDuCours {
  id: string;
  classeCode: string;
  classeLibelle: string;
  classeNiveau: string;
}
