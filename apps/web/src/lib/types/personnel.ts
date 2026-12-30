import type { SousServiceIT } from "@/lib/types/support-it";

/** Miroir partiel de PersonnelResponseDto — GET /personnels. */
export interface Personnel {
  id: string;
  nom: string;
  prenom: string;
  matricule: string;
  poste: string;
  departement: { id: string; nom: string } | null;
}

export type StatutEmploi = "FONCTIONNAIRE" | "CONTRACTUEL" | "VACATAIRE";

/** Miroir de PersonnelResponseDto. */
export interface FichePersonnel extends Personnel {
  statutEmploi: StatutEmploi;
  dateEmbauche: string;
  /** `null` : personne qui n'enseigne pas. */
  enseignant: ({ id: string } & ContenuEnseignant) | null;
  /** `null` : personne étrangère au support informatique. */
  technicien: { id: string; sousService: SousServiceIT } | null;
  /** `false` : personne partie ou suspendue. */
  actif: boolean;
  createdAt: string;
  updatedAt: string;
}

/** Corps de PUT /personnels/:id/enseignant ; le grade est un texte libre. */
export interface ContenuEnseignant {
  specialite: string;
  grade: string;
}

/** Miroir de CompteDisponibleDto — GET /personnels/comptes-disponibles. */
export interface CompteDisponible {
  id: string;
  nom: string;
  prenom: string;
  email: string;
}

/** Champs saisis ; `departementId` à `null` : sans département. */
export interface ContenuFiche {
  matricule: string;
  poste: string;
  statutEmploi: StatutEmploi;
  /** AAAA-MM-JJ. */
  dateEmbauche: string;
  departementId: string | null;
}
