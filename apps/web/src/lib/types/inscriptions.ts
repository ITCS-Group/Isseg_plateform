/**
 * Types miroir des DTO backend de l'inscription
 * (apps/api/src/scolarite/{registration,etudiants,pieces-requises,preuves-paiement}).
 * Les dates JSON arrivent en `string`.
 */

export type StatutDossier = "BROUILLON" | "SOUMIS" | "EN_TRAITEMENT" | "INSCRIT" | "REJETE";
export type TypeDossier = "INSCRIPTION" | "REINSCRIPTION";

// ── Dossiers ─────────────────────────────────────────────────────────────────

// Miroir de DossierInscriptionListItemDto
export interface DossierListItem {
  id: string;
  matricule: string | null;
  etudiantNom: string;
  etudiantPrenom: string;
  filiere: string;
  classeLibelle: string;
  statutDossier: StatutDossier;
  dateSoumission: string | null;
}

// Miroir de EtapeDossierDto
export interface EtapeDossier {
  de: StatutDossier | null;
  vers: StatutDossier;
  le: string;
  par: string;
  commentaire: string | null;
}

// Miroir de DossierInscriptionDetailResponseDto
export interface DossierDetail {
  id: string;
  statutDossier: StatutDossier;
  typeDossier: TypeDossier;
  /** À renvoyer en `expectedVersion` à la prochaine transition. */
  version: number;
  etudiant: {
    id: string;
    nom: string;
    prenom: string;
    matricule: string | null;
    ine: string | null;
    dateNaissance: string;
  };
  classe: { id: string; libelle: string; niveau: string; filiere: string };
  annee: { id: string; libelle: string };
  dateSoumission: string | null;
  dateValidation: string | null;
  motifRejet: string | null;
  createdAt: string;
  historique: EtapeDossier[];
}

// Miroir de CreateDossierInscriptionDto (sans `documentsFournis`, historique)
export interface CreateDossierBody {
  etudiantId: string;
  anneeId: string;
  classeId: string;
  typeDossier?: TypeDossier;
}

// Miroir de TransitionResultResponseDto
export interface TransitionResult {
  toStatus: StatutDossier;
  version: number;
  matricule?: string;
}

// ── Étudiants ────────────────────────────────────────────────────────────────

// Miroir de EtudiantListItemDto
export interface EtudiantListItem {
  id: string;
  nom: string;
  prenom: string;
  matricule: string | null;
  ine: string | null;
}

// Miroir de CreateEtudiantDto
export interface CreateEtudiantBody {
  nom: string;
  prenom: string;
  email: string;
  dateNaissance: string;
  telephone?: string;
  ine?: string;
}

// ── Pièces ───────────────────────────────────────────────────────────────────

// Miroir partiel de PieceRequiseResponseDto
export interface PieceRequise {
  id: string;
  libelle: string;
  description: string | null;
  obligatoire: boolean;
  fichierExige: boolean;
  nombreExemplaires: number;
}

// Miroir de PieceRequiseResponseDto : la même pièce, dans la liste tenue par la Scolarité
export interface PieceReferentiel extends PieceRequise {
  typeDossier: TypeDossier;
  code: string;
  filiereId: string | null;
  ordre: number;
  actif: boolean;
  source: string | null;
}

// Miroir partiel de PieceDossierDto
export interface PieceDossier {
  id: string;
  pieceRequiseId: string;
  fichier: { id: string; nomOriginal: string } | null;
  observation: string | null;
  constateLe: string;
  retireLe: string | null;
  motifRetrait: string | null;
}

// Miroir de PiecesDossierResponseDto
export interface PiecesDossier {
  complet: boolean;
  pieces: { pieceRequise: PieceRequise; constat: PieceDossier | null }[];
  historique: PieceDossier[];
}

// ── Preuves de paiement Parcoursup ───────────────────────────────────────────

// Miroir de PreuvePaiementResponseDto
export interface PreuvePaiement {
  id: string;
  referenceRecu: string;
  datePaiement: string;
  montant: number | null;
  saisieLe: string;
  enVigueur: boolean;
  annuleeLe: string | null;
  motifAnnulation: string | null;
}

// Miroir de ConstaterPreuvePaiementDto
export interface ConstaterPreuveBody {
  referenceRecu: string;
  datePaiement: string;
  montant?: number;
}
