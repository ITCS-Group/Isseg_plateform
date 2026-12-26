/**
 * Types miroir des DTO backend lus par l'étudiant sur ses propres notes
 * (apps/api/src/pedagogie/{lot-notes,reclamations-notes,resultats-annuels}/dto).
 * Les dates JSON arrivent en `string`.
 */

export type SessionNotes = "NORMALE" | "RATTRAPAGE";
export type TypeEpreuve = "CC" | "TP" | "EXAMEN" | "RATTRAPAGE";
export type ReponsePresentation = "EN_ATTENTE" | "VALIDE" | "CONTESTE" | "SANS_REACTION";
export type StatutReclamation = "DEPOSEE" | "FONDEE" | "NON_FONDEE" | "CORRIGEE";
export type StatutCours = "EN_ATTENTE" | "INCOMPLET" | "VALIDE" | "NON_VALIDE";

// Miroir de NotePublieeResponseDto
export interface NoteEpreuve {
  epreuveType: TypeEpreuve;
  note: number;
}

// Miroir de PresentationEtudiantResponseDto — GET /presentations-notes
export interface PresentationNotes {
  reponseId: string;
  lotId: string;
  /** Numéro de la présentation : 2, 3… quand le lot a été corrigé puis présenté de nouveau. */
  numero: number;
  coursCode: string;
  coursTitre: string;
  classeLibelle: string;
  anneeLibelle: string;
  session: SessionNotes;
  echeance: string;
  reponse: ReponsePresentation;
  motif: string | null;
  reponduLe: string | null;
  traiteeLe: string | null;
  traitement: string | null;
  notes: NoteEpreuve[];
}

// Miroir de ResultatLotResponseDto — GET /resultats
export interface ResultatCoursPublie {
  lotId: string;
  coursCode: string;
  coursTitre: string;
  anneeLibelle: string;
  session: SessionNotes;
  publieLe: string;
  consulteLe: string;
  notes: NoteEpreuve[];
}

// Miroir de EtatReclamationsLotResponseDto — GET /reclamations-notes/lots/:lotId/etat
// (`reclamations`, toujours nul pour un étudiant, est omis)
export interface EtatReclamationsLot {
  lotId: string;
  publieLe: string;
  echeance: string;
  dureeJours: number;
  periodeOuverte: boolean;
  cloture: boolean;
}

// Miroir partiel de ReclamationNotesResponseDto — GET /reclamations-notes/miennes
export interface ReclamationNotes {
  id: string;
  lotId: string;
  coursCode: string;
  coursTitre: string;
  classeLibelle: string;
  anneeLibelle: string;
  session: SessionNotes;
  noteVisee: { noteId: string; epreuveType: TypeEpreuve; note: number } | null;
  motif: string;
  statut: StatutReclamation;
  deposeeLe: string;
  decideeLe: string | null;
  motifDecision: string | null;
}

// Miroir partiel de ReclamationNotesDetailResponseDto — GET /reclamations-notes/:id
export interface ReclamationNotesDetail extends ReclamationNotes {
  evenements: { statut: StatutReclamation; commentaire: string | null; createdAt: string }[];
}

/** Réclamation vue par la section et la DGA Études — GET /reclamations-notes. */
export interface ReclamationInstruite extends ReclamationNotes {
  matricule: string | null;
  etudiantNom: string;
  etudiantPrenom: string;
  /** Verrou optimiste, renvoyé avec la décision. */
  version: number;
}

/** GET /reclamations-notes/:id pour ces mêmes comptes, et réponse d'une décision. */
export type ReclamationInstruiteDetail = ReclamationInstruite & ReclamationNotesDetail;

// Miroir de ResultatCoursResponseDto
export interface ResultatCoursAnnuel {
  coursClasseId: string;
  codeCours: string;
  titre: string;
  coefficient: number | null;
  credits: number | null;
  statut: StatutCours;
  moyenneSessionNormale: number | null;
  noteRattrapage: number | null;
  rattrapageApplique: boolean;
  moyenne: number | null;
  creditsAcquis: number;
  raison: string | null;
}

/** Miroir de ResultatAnnuelResumeDto — ligne de GET /resultats-annuels/classes/:classeId */
export interface ResultatAnnuelResume {
  etudiantId: string;
  matricule: string | null;
  ine: string | null;
  nom: string;
  prenom: string;
  complet: boolean;
  moyenneGenerale: number | null;
  mention: string | null;
  creditsValides: number;
  creditsInscrits: number;
  nombreDettes: number;
}

// Miroir partiel de ResultatAnnuelResponseDto — GET /resultats-annuels/moi et /etudiants/:etudiantId
export interface ResultatAnnuel extends ResultatAnnuelResume {
  anneeLibelle: string;
  classeLibelle: string;
  filiereCode: string;
  cours: ResultatCoursAnnuel[];
  dettes: { coursClasseId: string; codeCours: string; titre: string }[];
  progression: {
    creditsCumules: number;
    creditsObjectifDiplome: number;
    anneesNonCalculees: string[];
  };
}
