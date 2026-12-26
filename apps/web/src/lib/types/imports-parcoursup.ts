/** Miroirs de apps/api/src/scolarite/import-parcoursup/dto/import-parcoursup.dto.ts. */

export type StatutImport = "A_VALIDER" | "EN_COURS" | "TERMINE" | "ABANDONNE";
export type StatutLigne = "A_CREER" | "A_RATTACHER" | "DOUBLON" | "REJETEE" | "ECARTEE" | "IMPORTEE";

export interface ImportParcoursup {
  id: string;
  statut: StatutImport;
  annee: string;
  nomFichier: string;
  nombreLignes: number;
  bilan: Record<StatutLigne, number>;
  deposeLe: string;
  valideLe: string | null;
  termineLe: string | null;
  abandonneLe: string | null;
  motifAbandon: string | null;
}

export interface ImportParcoursupDetail extends ImportParcoursup {
  /** Donnée de la plateforme → en-tête reconnu dans le fichier. */
  colonnesReconnues: Record<string, string>;
  colonnesIgnorees: string[];
}

export interface DepotImport extends ImportParcoursupDetail {
  /** Faux si ce fichier avait déjà un import ouvert, renvoyé tel quel. */
  nouveau: boolean;
}

export interface ApplicationImport extends ImportParcoursupDetail {
  traitees: number;
  restantes: number;
}

export interface LigneImport {
  id: string;
  numero: number;
  statut: StatutLigne;
  motifs: string[];
  ine: string | null;
  nom: string | null;
  prenom: string | null;
  email: string | null;
  dateNaissance: string | null;
  codeClasse: string | null;
  dossierId: string | null;
}
