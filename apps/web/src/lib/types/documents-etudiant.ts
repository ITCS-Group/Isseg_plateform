/**
 * Types miroir des DTO backend lus par l'étudiant pour ses relevés, documents
 * officiels et diplômes (apps/api/src/pedagogie/releves-notes/dto,
 * apps/api/src/scolarite/{documents-officiels,etudiants}/dto).
 * Les dates JSON arrivent en `string`.
 */

export type StatutDocumentGenere = "DEMANDE" | "GENERE" | "ECHEC";

export type TypeDocumentOfficiel =
  | "ATTESTATION_NIVEAU"
  | "ATTESTATION_INSCRIPTION"
  | "ATTESTATION_REINSCRIPTION"
  | "ATTESTATION_ORIENTATION"
  | "ATTESTATION_SOUTENANCE"
  | "CERTIFICAT_SCOLARITE"
  | "RELEVE_EXTRAIT_ANNUEL";

export type StatutDemandeDocument =
  | "DEPOSEE"
  | "CONFORME"
  | "PAIEMENT_CONSTATE"
  | "DELIVREE"
  | "REJETEE"
  | "ANNULEE";

export type ActionDemandeDocument =
  | "DEPOT"
  | "CONFORMITE"
  | "PAIEMENT"
  | "GENERATION"
  | "DELIVRANCE"
  | "REJET"
  | "ANNULATION";

export type StatutDiplome =
  | "ELABORE"
  | "SIGNE_DEPARTEMENT"
  | "SIGNE_DIRECTION"
  | "DELIVRE"
  | "REJETE"
  | "ANNULE";

export type ActionDiplome =
  | "ELABORATION"
  | "SIGNATURE_DEPARTEMENT"
  | "SIGNATURE_DIRECTION"
  | "DELIVRANCE"
  | "REJET"
  | "ANNULATION";

// Miroir de MonInscriptionDto — GET /etudiants/moi/inscriptions
export interface MonInscription {
  anneeId: string;
  anneeLibelle: string;
  classeLibelle: string;
  niveau: string;
  filiereNom: string;
}

// Miroir de ReleveNotesResponseDto — GET /releves-notes/moi, et GET /releves-notes?etudiantId= (Scolarité)
export interface ReleveNotes {
  documentId: string;
  numero: string;
  statut: StatutDocumentGenere;
  anneeId: string;
  anneeLibelle: string;
  classeLibelle: string;
  demandeLe: string;
  genereLe: string | null;
  fichierId: string | null;
  revoqueLe: string | null;
}

// Miroir de DemandeReleveResponseDto — POST /releves-notes/moi, et POST /releves-notes (Scolarité)
export interface DemandeReleve extends ReleveNotes {
  /** Faux si un relevé de résultats identiques existait déjà. */
  nouveau: boolean;
  /** Numéro du relevé précédent, remplacé par celui-ci. */
  remplace: string | null;
}

// Miroir de DocumentLieDto
export interface DocumentLie {
  id: string;
  numero: string;
  statut: StatutDocumentGenere;
  fichierId: string | null;
  revoqueLe: string | null;
}

// Miroir partiel de DemandeDocumentDto — GET /demandes-documents/mes-demandes
export interface DemandeDocument {
  id: string;
  type: TypeDocumentOfficiel;
  libelleType: string;
  anneeLibelle: string;
  statut: StatutDemandeDocument;
  payante: boolean;
  parEtudiant: boolean;
  document: DocumentLie | null;
  delivreLe: string | null;
  createdAt: string;
}

// Miroir partiel de DemandeDocumentDetailDto — GET /demandes-documents/:id
export interface DemandeDocumentDetail extends DemandeDocument {
  motifDemande: string | null;
  paiementReference: string | null;
  paiementDate: string | null;
  remisA: string | null;
  motifRejet: string | null;
  motifAnnulation: string | null;
  journal: { action: ActionDemandeDocument; createdAt: string }[];
}

// Miroir partiel de DiplomeDto — GET /diplomes/mes-diplomes
export interface Diplome {
  id: string;
  anneeLibelle: string;
  intitule: string;
  mention: string | null;
  statut: StatutDiplome;
  document: DocumentLie | null;
  createdAt: string;
}

// Miroir partiel de DiplomeDetailDto — GET /diplomes/:id
export interface DiplomeDetail extends Diplome {
  delivreLe: string | null;
  remisA: string | null;
  motifRejet: string | null;
  motifAnnulation: string | null;
  journal: { action: ActionDiplome; createdAt: string }[];
}
