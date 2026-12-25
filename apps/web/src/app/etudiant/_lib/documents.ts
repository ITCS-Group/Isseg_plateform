import type {
  ActionDemandeDocument,
  ActionDiplome,
  DemandeDocument,
  DocumentLie,
  MonInscription,
  ReleveNotes,
  StatutDiplome,
  TypeDocumentOfficiel,
} from "@/lib/types/documents-etudiant";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";

const ATTENTE = "bg-status-orange/10 text-status-orange";
const FAVORABLE = "bg-status-green/10 text-status-green";
const DEFAVORABLE = "bg-status-red/10 text-status-red";
const NEUTRE = "bg-status-neutral/10 text-status-neutral";

interface Badge {
  label: string;
  className: string;
}

/** Miroir de LIBELLES_TYPES (apps/api/src/scolarite/documents-officiels/types-documents.ts). */
export const TYPE_DOCUMENT_LABELS: Record<TypeDocumentOfficiel, string> = {
  ATTESTATION_INSCRIPTION: "Attestation d'inscription",
  ATTESTATION_REINSCRIPTION: "Attestation de réinscription",
  ATTESTATION_NIVEAU: "Attestation de niveau",
  ATTESTATION_ORIENTATION: "Attestation d'orientation de fin de cycle",
  ATTESTATION_SOUTENANCE: "Attestation de soutenance",
  CERTIFICAT_SCOLARITE: "Certificat de scolarité",
  RELEVE_EXTRAIT_ANNUEL: "Relevé de notes (extrait annuel)",
};

export const TYPES_DOCUMENT = Object.keys(TYPE_DOCUMENT_LABELS) as TypeDocumentOfficiel[];

/** Miroir de la limite de `motifDemande` (ContenuDemandeDocumentDto). */
export const MOTIF_DEMANDE_MAX = 500;

/**
 * État d'une demande, dit du point de vue de l'étudiant : ce qui est attendu,
 * et de qui. Le statut seul ne suffit pas, le document étant numéroté sans
 * changement de statut.
 */
export function badgeDemande(d: Pick<DemandeDocument, "statut" | "payante" | "document">): Badge {
  switch (d.statut) {
    case "DEPOSEE":
      return { label: "En cours d'examen", className: ATTENTE };
    case "DELIVREE":
      return { label: "Délivré", className: FAVORABLE };
    case "REJETEE":
      return { label: "Rejetée", className: DEFAVORABLE };
    case "ANNULEE":
      return { label: "Annulé, plus valide", className: DEFAVORABLE };
    default:
      if (d.document?.statut === "GENERE") return { label: "À retirer à la Scolarité", className: FAVORABLE };
      if (d.statut === "CONFORME" && d.payante && !d.document) {
        return { label: "Reçu de paiement à présenter", className: ATTENTE };
      }
      return { label: "En cours d'édition", className: ATTENTE };
  }
}

export const DIPLOME_BADGES: Record<StatutDiplome, Badge> = {
  ELABORE: { label: "En cours de signature", className: ATTENTE },
  SIGNE_DEPARTEMENT: { label: "En cours de signature", className: ATTENTE },
  SIGNE_DIRECTION: { label: "Signé, remis par la Scolarité", className: FAVORABLE },
  DELIVRE: { label: "Délivré", className: FAVORABLE },
  REJETE: { label: "Rejeté", className: DEFAVORABLE },
  ANNULE: { label: "Annulé, plus valide", className: DEFAVORABLE },
};

export function badgeReleve(r: Pick<ReleveNotes, "statut" | "revoqueLe">): Badge {
  if (r.revoqueLe) return { label: "Remplacé ou annulé", className: NEUTRE };
  if (r.statut === "GENERE") return { label: "Disponible", className: FAVORABLE };
  if (r.statut === "ECHEC") return { label: "Édition interrompue", className: DEFAVORABLE };
  return { label: "En préparation", className: ATTENTE };
}

/** PDF proposé au téléchargement : édité, et toujours valide. */
export function fichierValide(d: Pick<DocumentLie, "fichierId" | "revoqueLe"> | null): string | null {
  return d && !d.revoqueLe ? d.fichierId : null;
}

export const ACTION_DEMANDE_LABELS: Record<ActionDemandeDocument, string> = {
  DEPOT: "Demande déposée",
  CONFORMITE: "Demande déclarée conforme",
  PAIEMENT: "Reçu de paiement constaté",
  GENERATION: "Édition du document lancée",
  DELIVRANCE: "Document délivré",
  REJET: "Demande rejetée",
  ANNULATION: "Document annulé",
};

export const ACTION_DIPLOME_LABELS: Record<ActionDiplome, string> = {
  ELABORATION: "Diplôme élaboré par la Scolarité",
  SIGNATURE_DEPARTEMENT: "Signé par le chef de département",
  SIGNATURE_DIRECTION: "Signé par la direction",
  DELIVRANCE: "Diplôme délivré",
  REJET: "Diplôme rejeté",
  ANNULATION: "Diplôme annulé",
};

/** Années d'inscription de l'étudiant connecté, la plus récente d'abord. */
export function useMesInscriptions(token: string | null) {
  return usePaginatedFetch<MonInscription>("/etudiants/moi/inscriptions", {
    token,
    limit: 20,
    enabled: !!token,
  });
}
