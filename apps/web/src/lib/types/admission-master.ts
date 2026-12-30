import type { Acteur } from "./acteur";

// Miroirs partiels de apps/api/src/admission-master/dto/admission-master.dto.ts

export type StatutCandidature =
  | "DEPOSEE"
  | "RECEVABLE"
  | "IRRECEVABLE"
  | "ADMISE"
  | "LISTE_ATTENTE"
  | "NON_ADMISE"
  | "RETIREE";

export type ActionCandidature =
  | "DEPOT"
  | "MODIFICATION"
  | "PIECE_RECUE"
  | "PIECE_RETIREE"
  | "RECEVABILITE"
  | "NOTES"
  | "DECISION"
  | "RETRAIT";

export interface CampagneAdmission {
  id: string;
  filiereNom: string;
  anneeLibelle: string;
  places: number;
  /** Dernier jour de dépôt, compris (AAAA-MM-JJ). */
  dateLimite: string;
  /** En francs guinéens ; `null` : aucun frais. */
  fraisDossier: number | null;
  /** Verrou optimiste, à renvoyer avec chaque modification. */
  version: number;
}

export interface PieceAdmission {
  id: string;
  libelle: string;
  obligatoire: boolean;
}

/** GET /admissions-master/campagnes/:id, et réponse de chaque enregistrement. */
export interface CampagneAdmissionDetail extends CampagneAdmission {
  pieces: PieceAdmission[];
  /** Statuts sans candidature : absents. */
  compteurs: Partial<Record<StatutCandidature, number>>;
  /** Moyenne exigée, sur 10. */
  moyenneMinimum: number;
  /** Part de l'écrit dans la moyenne, en %. */
  poidsEcrit: number;
}

/** Corps de POST /campagnes (avec programme et année) et de PUT /campagnes/:id (avec version). */
export interface ContenuCampagne {
  places: number;
  dateLimite: string;
  fraisDossier: number | null;
  /** Sans `id` : nouvelle pièce. */
  pieces: { id?: string; libelle: string; obligatoire: boolean }[];
}

export interface Candidature {
  id: string;
  nom: string;
  prenom: string;
  statut: StatutCandidature;
  moyenne: number | null;
  createdAt: string;
}

export interface PieceSuivie extends PieceAdmission {
  recueLe: string | null;
  fichierId: string | null;
}

/** Corps de POST /campagnes/:id/candidatures et, avec `version`, de PUT /candidatures/:id. */
export interface IdentiteCandidat {
  nom: string;
  prenom: string;
  dateNaissance: string;
  telephone: string;
  email: string | null;
  diplome: string;
  etablissement: string | null;
  referencePaiement: string | null;
  /** Seule valeur admise : l'accord se donne, il ne se retire pas. */
  fraisAcceptes?: true;
}

/** GET /admissions-master/candidatures/:id, et réponse de chaque action. */
export interface CandidatureDetail extends Candidature, Omit<IdentiteCandidat, "fraisAcceptes"> {
  campagne: CampagneAdmission;
  fraisAcceptesLe: string | null;
  noteEcrit: number | null;
  noteOral: number | null;
  motif: string | null;
  version: number;
  pieces: PieceSuivie[];
  /** Ce qui empêche de déclarer le dossier recevable. */
  manques: string[];
  journal: {
    action: ActionCandidature;
    statut: StatutCandidature;
    motif: string | null;
    acteur: Acteur;
    createdAt: string;
  }[];
}
