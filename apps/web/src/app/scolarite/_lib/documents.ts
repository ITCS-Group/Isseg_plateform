import type { StatutDemandeDocument } from "@/lib/types/documents-etudiant";
import type { DemandeScolarite } from "@/lib/types/documents-scolarite";

const A_FAIRE = "bg-status-orange/10 text-status-orange";
const FAVORABLE = "bg-status-green/10 text-status-green";
const DEFAVORABLE = "bg-status-red/10 text-status-red";
const NEUTRE = "bg-status-neutral/10 text-status-neutral";

/**
 * Rôles qui instruisent et consultent les demandes, valeur par défaut de
 * `DOCUMENTS_OFFICIELS_ROLES_*`. `ADMIN` n'en fait pas partie : l'API lui
 * refuse la liste, l'entrée du menu lui est donc épargnée.
 */
export const ROLES_DEMANDES_DOCUMENTS = ["SCOLARITE"];

/** Rôle qui délivre et lit les relevés de tout étudiant, miroir de `ROLE_DELIVRANCE_RELEVES` (API). */
export const ROLES_RELEVES = ["SCOLARITE"];

/** Libellés du filtre, sur le statut enregistré. */
export const STATUT_DEMANDE_LABELS: Record<StatutDemandeDocument, string> = {
  DEPOSEE: "À examiner",
  CONFORME: "Conforme",
  PAIEMENT_CONSTATE: "Paiement constaté",
  DELIVREE: "Délivrée",
  REJETEE: "Rejetée",
  ANNULEE: "Annulée",
};

export const STATUTS_DEMANDE = Object.keys(STATUT_DEMANDE_LABELS) as StatutDemandeDocument[];

/** Ce que la demande attend, le statut seul ne disant rien du document édité. */
export type EtapeDemande =
  | "EXAMEN"
  | "PAIEMENT"
  | "EDITION"
  | "REEDITION"
  | "PDF_EN_COURS"
  | "PDF_EN_ECHEC"
  | "REMISE"
  | "DELIVREE"
  | "REJETEE"
  | "ANNULEE";

export function etapeDemande(d: Pick<DemandeScolarite, "statut" | "payante" | "document">): EtapeDemande {
  switch (d.statut) {
    case "DEPOSEE":
      return "EXAMEN";
    case "DELIVREE":
    case "REJETEE":
    case "ANNULEE":
      return d.statut;
    default:
      if (d.document?.revoqueLe) return "REEDITION";
      if (d.document?.statut === "GENERE") return "REMISE";
      if (d.document?.statut === "ECHEC") return "PDF_EN_ECHEC";
      if (d.document) return "PDF_EN_COURS";
      return d.statut === "CONFORME" && d.payante ? "PAIEMENT" : "EDITION";
  }
}

export const ETAPE_BADGES: Record<EtapeDemande, { label: string; className: string }> = {
  EXAMEN: { label: "À examiner", className: A_FAIRE },
  PAIEMENT: { label: "Reçu à constater", className: A_FAIRE },
  EDITION: { label: "À éditer", className: A_FAIRE },
  REEDITION: { label: "Document révoqué, à rééditer", className: DEFAVORABLE },
  PDF_EN_COURS: { label: "PDF en préparation", className: NEUTRE },
  PDF_EN_ECHEC: { label: "Édition en échec", className: DEFAVORABLE },
  REMISE: { label: "À remettre", className: A_FAIRE },
  DELIVREE: { label: "Délivrée", className: FAVORABLE },
  REJETEE: { label: "Rejetée", className: DEFAVORABLE },
  ANNULEE: { label: "Annulée", className: DEFAVORABLE },
};
