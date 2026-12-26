import type { DocumentGenere } from "@/lib/types/documents-generes";
import {
  BADGE_A_FAIRE,
  BADGE_DEFAVORABLE,
  BADGE_FAVORABLE,
} from "@/components/diplomes/signataire";
import { REGISTRES_ATTENDUS } from "../../registres/_lib/registres";

export const PAGE_DOCUMENTS = "/admin/documents";

/** Miroirs de RevoquerDocumentDto (API). */
export const MOTIF_REVOCATION_MIN = 3;
export const MOTIF_REVOCATION_MAX = 500;

export const STATUTS_DOCUMENT: Record<DocumentGenere["statut"], { label: string; className: string }> = {
  DEMANDE: { label: "En attente", className: BADGE_A_FAIRE },
  GENERE: { label: "Établi", className: BADGE_FAVORABLE },
  ECHEC: { label: "En échec", className: BADGE_DEFAVORABLE },
};

/** La révocation prime : elle est indépendante de la production du PDF. */
export const badgeDocument = (d: Pick<DocumentGenere, "statut" | "revoqueLe">) =>
  d.revoqueLe ? { label: "Révoqué", className: BADGE_DEFAVORABLE } : STATUTS_DOCUMENT[d.statut];

/** Libellé d'un registre ; un registre créé hors de la liste attendue garde son code. */
export const nomRegistre = (code: string) => REGISTRES_ATTENDUS.find((r) => r.code === code)?.libelle ?? code;
