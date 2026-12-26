// Miroirs partiels de apps/api/src/memoires/dto/memoires.dto.ts

export type StatutMemoire =
  | "PROPOSE"
  | "VALIDE"
  | "DEPOSE"
  | "AUTORISE"
  | "PROGRAMME"
  | "SOUTENU"
  | "REFUSE"
  | "ABANDONNE";

export type ActionMemoire =
  | "PROPOSITION"
  | "MODIFICATION"
  | "VALIDATION_SUJET"
  | "REFUS_SUJET"
  | "CHANGEMENT_ENCADREMENT"
  | "DEPOT"
  | "AVIS_FAVORABLE"
  | "CORRECTIONS_DEMANDEES"
  | "PROGRAMMATION"
  | "ADMISSION"
  | "AJOURNEMENT"
  | "ABANDON";

export type QualiteJury = "PRESIDENT" | "RAPPORTEUR" | "EXAMINATEUR" | "ENCADRANT";

export interface Memoire {
  id: string;
  sujet: string;
  statut: StatutMemoire;
  /** Augmente à chaque demande de corrections et à chaque ajournement. */
  tour: number;
  /** Verrou optimiste, à renvoyer avec chaque action. */
  version: number;
  annee: string;
  filiere: string;
  encadrant: { id: string; nom: string; prenom: string } | null;
  dateSoutenance: string | null;
  creeLe: string;
}

export interface PieceMemoire {
  fichierId: string;
  type: "MANUSCRIT" | "PROCES_VERBAL";
  tour: number;
  nomOriginal: string;
  taille: number;
  ajouteeLe: string;
}

export interface EtapeMemoire {
  action: ActionMemoire;
  statut: StatutMemoire;
  tour: number;
  motif: string | null;
  date: string;
}

export interface MembreJury {
  qualite: QualiteJury;
  nom: string;
  externe: boolean;
  /** Fiche du personnel, `null` pour un membre extérieur ; absent pour l'étudiant. */
  personnelId?: string | null;
}

export interface MemoireDetail extends Memoire {
  problematique: string | null;
  encadrantSouhaite: string | null;
  coEncadrant: string | null;
  lieuSoutenance: string | null;
  jury: MembreJury[];
  pieces: PieceMemoire[];
  historique: EtapeMemoire[];
}

/** Mémoire vu par la gestion, l'encadrant ou le jury — GET /memoires. */
export interface MemoireSuivi extends Memoire {
  etudiant: { id: string; nom: string; prenom: string; matricule: string | null };
}

/** GET /memoires/:id pour ces mêmes comptes, et réponse de chaque action. */
export type MemoireSuiviDetail = MemoireSuivi &
  MemoireDetail & {
    /** Le compte est l'encadrant : lui seul rend l'avis sur le manuscrit. */
    estEncadrant: boolean;
  };

/** Corps de POST /memoires et, avec `version`, de PUT /memoires/:id. */
export interface SujetMemoire {
  sujet: string;
  problematique?: string;
  encadrantSouhaite?: string;
}

export interface SujetRepertoire {
  id: string;
  sujet: string;
  annee: string;
  filiere: string;
  statut: StatutMemoire;
}

export interface SujetProche {
  sujet: string;
  annee: string;
  filiere: string;
  source: "MEMOIRE" | "BIBLIOTHEQUE";
  /** En % (100 : mêmes mots). */
  ressemblance: number;
}
