import type { DiplomeInstruit } from "@/lib/types/diplomes";
import type { StatutDiplome } from "@/lib/types/documents-etudiant";

const A_FAIRE = "bg-status-orange/10 text-status-orange";
const FAVORABLE = "bg-status-green/10 text-status-green";
const DEFAVORABLE = "bg-status-red/10 text-status-red";
const NEUTRE = "bg-status-neutral/10 text-status-neutral";

/**
 * Rôle qui élabore, remet et annule les diplômes, valeur par défaut de
 * `DIPLOME_ROLES_*`. `ADMIN` n'en fait pas partie : l'API lui refuse la liste.
 */
export const ROLES_DIPLOMES = ["SCOLARITE"];

/** Miroirs des limites de ElaborerDiplomeDto, RejetDto et AnnulationDto (API). */
export const INTITULE_MAX = 300;
export const MENTION_MAX = 100;
export const MOTIF_DIPLOME_MAX = 500;
export const MOTIF_ANNULATION_MIN = 3;

/** Libellés du filtre, sur le statut enregistré. */
export const STATUT_DIPLOME_LABELS: Record<StatutDiplome, string> = {
  ELABORE: "Attend le département",
  SIGNE_DEPARTEMENT: "Attend la direction",
  SIGNE_DIRECTION: "Signé, à remettre",
  DELIVRE: "Délivré",
  REJETE: "Rejeté",
  ANNULE: "Annulé",
};

export const STATUTS_DIPLOME = Object.keys(STATUT_DIPLOME_LABELS) as StatutDiplome[];

/** Ce que le diplôme attend : une fois signé, le statut ne dit rien du PDF. */
export type EtapeDiplome =
  | Exclude<StatutDiplome, "SIGNE_DIRECTION">
  | "PDF_EN_COURS"
  | "PDF_EN_ECHEC"
  | "DOCUMENT_REVOQUE"
  | "REMISE";

export function etapeDiplome(d: Pick<DiplomeInstruit, "statut" | "document">): EtapeDiplome {
  if (d.statut !== "SIGNE_DIRECTION") return d.statut;
  if (d.document?.revoqueLe) return "DOCUMENT_REVOQUE";
  if (d.document?.statut === "GENERE") return "REMISE";
  return d.document?.statut === "ECHEC" ? "PDF_EN_ECHEC" : "PDF_EN_COURS";
}

const ETAPE_DIPLOME_BADGES: Record<EtapeDiplome, { label: string; className: string }> = {
  ELABORE: { label: STATUT_DIPLOME_LABELS.ELABORE, className: NEUTRE },
  SIGNE_DEPARTEMENT: { label: STATUT_DIPLOME_LABELS.SIGNE_DEPARTEMENT, className: NEUTRE },
  PDF_EN_COURS: { label: "Signé, PDF en préparation", className: NEUTRE },
  PDF_EN_ECHEC: { label: "Édition en échec", className: DEFAVORABLE },
  DOCUMENT_REVOQUE: { label: "Document révoqué", className: DEFAVORABLE },
  REMISE: { label: "À remettre", className: A_FAIRE },
  DELIVRE: { label: STATUT_DIPLOME_LABELS.DELIVRE, className: FAVORABLE },
  REJETE: { label: STATUT_DIPLOME_LABELS.REJETE, className: DEFAVORABLE },
  ANNULE: { label: STATUT_DIPLOME_LABELS.ANNULE, className: DEFAVORABLE },
};

export function badgeDiplome(d: Pick<DiplomeInstruit, "statut" | "document">) {
  return ETAPE_DIPLOME_BADGES[etapeDiplome(d)];
}
