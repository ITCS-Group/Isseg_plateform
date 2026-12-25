import type {
  ActionDemandeDocument,
  DemandeDocument,
  DemandeDocumentDetail,
  TypeDocumentOfficiel,
} from "@/lib/types/documents-etudiant";

/**
 * Types miroir des DTO lus et envoyés par la Scolarité pour instruire les
 * demandes de documents officiels
 * (apps/api/src/scolarite/documents-officiels/dto/demandes-documents.dto.ts).
 */

// Miroir de EtudiantResumeDto
export interface EtudiantResume {
  id: string;
  matricule: string | null;
  nom: string;
  prenom: string;
}

// Miroir partiel de DemandeDocumentDto — GET /demandes-documents
export interface DemandeScolarite extends DemandeDocument {
  etudiant: EtudiantResume;
  /** Verrou optimiste, renvoyé avec chaque action. */
  version: number;
}

// Miroir partiel de DemandeDocumentDetailDto — GET /demandes-documents/:id
export interface DemandeScolariteDetail
  extends DemandeScolarite,
    Omit<DemandeDocumentDetail, keyof DemandeDocument | "journal"> {
  complement: string | null;
  paiementMontant: number | null;
  journal: { action: ActionDemandeDocument; motif: string | null; createdAt: string }[];
}

// Miroir de CreerDemandeDocumentDto — POST /demandes-documents
export interface CreerDemandeBody {
  matricule: string;
  type: TypeDocumentOfficiel;
  anneeId: string;
  motifDemande?: string;
}
