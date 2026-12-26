import type { Paginated } from "@/lib/pagination";
import type { NoteEpreuve, ReponsePresentation, SessionNotes, TypeEpreuve } from "./notes-etudiant";

// Miroirs partiels de apps/api/src/pedagogie/{lot-notes,note-etudiant}/dto. Les dates JSON arrivent en `string`.

export type EtapeCircuitNotes =
  | "SAISIE_ENSEIGNANT"
  | "PRESENTATION_ETUDIANTS"
  | "SECTION"
  | "COMITE_PROGRAMME"
  | "CONSEIL_DEPARTEMENT"
  | "COMMISSION_PEDAGOGIQUE"
  | "GRAND_CONSEIL"
  | "PUBLIE";

export type DecisionNotes = "APPROUVE" | "REJETE" | "RENVOYE";

/** Ligne de GET /lots-notes, GET /lots-notes/a-decider et GET /lots-notes/depots. */
export interface LotNotes {
  id: string;
  coursClasseId: string;
  anneeId: string;
  session: SessionNotes;
  etapeCourante: EtapeCircuitNotes;
  /** Verrou optimiste, renvoyé avec chaque décision. */
  version: number;
  publieLe: string | null;
  /** Corrections approuvées après publication ; 0 pour la version publiée. */
  versionRectificative: number;
  updatedAt: string;
  coursCode: string;
  coursTitre: string;
  classeLibelle: string;
  anneeLibelle: string;
  /** Dernière présentation aux étudiants ; nulle avant la première soumission. */
  presentation: {
    ouverteLe: string;
    echeance: string;
    clotureeLe: string | null;
    nombreEtudiants: number;
    nombreValidees: number;
    nombreContestees: number;
    /** Connu à la clôture seulement. */
    nombreSansReaction: number | null;
  } | null;
}

/** GET /lots-notes/:id, et réponse d'une décision. */
export interface LotNotesDetail extends LotNotes {
  decisions: {
    id: string;
    etape: EtapeCircuitNotes;
    decision: DecisionNotes;
    approbateurNom: string;
    approbateurPrenom: string;
    motif: string | null;
    decidedAt: string;
  }[];
}

/** Ligne de GET /notes-etudiant. */
export interface NoteEtudiantLigne {
  id: string;
  inscriptionId: string;
  noteBrute: number;
  epreuveType: TypeEpreuve;
  etudiantNom: string;
  etudiantPrenom: string;
  etudiantMatricule: string | null;
}

/** Ligne de GET /lots-notes/:id/depot. */
export interface EtudiantDepot {
  etudiantId: string;
  matricule: string | null;
  nom: string;
  prenom: string;
  consulteLe: string | null;
  notes: NoteEpreuve[];
}

/** GET /lots-notes/:id/depot. */
export interface DepotLot extends Paginated<EtudiantDepot> {
  lot: LotNotes;
}

/** Ligne de GET /lots-notes/:id/presentation. */
export interface ReponseEtudiant {
  reponseId: string;
  matricule: string | null;
  nom: string;
  prenom: string;
  reponse: ReponsePresentation;
  motif: string | null;
  traitement: string | null;
}
