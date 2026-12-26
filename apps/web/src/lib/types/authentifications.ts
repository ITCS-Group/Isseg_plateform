import type { StatutDiplome } from "./documents-etudiant";

/** Miroirs de apps/api/src/scolarite/authentification-diplomes/dto/authentification-diplomes.dto.ts. */

export type StatutAuthentification = "DEPOSEE" | "CONCLUE" | "SANS_SUITE";
export type ResultatAuthentification = "AUTHENTIQUE" | "FAUX" | "FALSIFIE" | "DENATURE";
export type ChampCompare =
  | "numero"
  | "nom"
  | "prenom"
  | "dateNaissance"
  | "intitule"
  | "mention"
  | "anneeUniversitaire";

/** Ce qui est lu sur le diplôme présenté, et qui le présente. */
export interface CreerAuthentificationBody {
  demandeur: string;
  contactDemandeur?: string;
  referenceDemande?: string;
  numero?: string;
  nom: string;
  prenom: string;
  dateNaissance?: string;
  intitule: string;
  mention?: string;
  anneeUniversitaire?: string;
}

export interface Authentification {
  id: string;
  demandeur: string;
  numero: string | null;
  nom: string;
  prenom: string;
  statut: StatutAuthentification;
  resultat: ResultatAuthentification | null;
  closeLe: string | null;
  version: number;
  createdAt: string;
}

export interface ComparaisonDiplome {
  diplomeId: string;
  numero: string | null;
  statutDiplome: StatutDiplome;
  /** Diplôme annulé ou document révoqué. */
  revoqueLe: string | null;
  /** `concorde` : `null` quand la valeur n'a pas été relevée. */
  champs: { champ: ChampCompare; presente: string | null; delivre: string | null; concorde: boolean | null }[];
  /** `null` sans scan ou sans PDF archivé. */
  fichierIdentique: boolean | null;
}

export interface CandidatDiplome {
  diplomeId: string;
  numero: string | null;
  nom: string;
  prenom: string;
  intitule: string;
  anneeLibelle: string;
}

export interface ReponseComparaison {
  comparaison: ComparaisonDiplome | null;
  candidats: CandidatDiplome[];
}

export interface AuthentificationDetail extends Authentification {
  contactDemandeur: string | null;
  referenceDemande: string | null;
  dateNaissance: string | null;
  intitule: string;
  mention: string | null;
  anneeUniversitaire: string | null;
  fichierId: string | null;
  referenceArchive: string | null;
  motif: string | null;
  /** Figée à la conclusion. */
  comparaison: ComparaisonDiplome | null;
  journal: { action: "DEPOT" | "SCAN" | "CONCLUSION" | "CLASSEMENT"; motif: string | null; createdAt: string }[];
}
