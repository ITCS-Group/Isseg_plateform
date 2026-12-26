import type { TypeEpreuve } from "./notes-etudiant";

// Miroirs partiels de apps/api/src/pedagogie/{cours-classe,feuille-notes,epreuve}/dto.

/** Ligne de GET /cours-classes : un cours donné à une classe. */
export interface CoursClasse {
  id: string;
  coursCode: string;
  coursTitre: string;
  classeLibelle: string;
  classeNiveau: string;
}

/** Ligne de GET /cours-classes/:id/annees. */
export interface AnneeCoursClasse {
  id: string;
  libelle: string;
  estActive: boolean;
}

/** Ligne de GET /epreuves. */
export interface Epreuve {
  id: string;
  type: TypeEpreuve;
  createdAt: string;
}

/** Ligne de GET /cours-classes/:id/etudiants. */
export interface EtudiantFeuille {
  inscriptionId: string;
  matricule: string | null;
  nom: string;
  prenom: string;
  estActive: boolean;
  notes: { id: string; epreuveId: string; noteBrute: number }[];
}
