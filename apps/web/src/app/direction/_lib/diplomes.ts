import type { StatutDiplome } from "@/lib/types/documents-etudiant";

/** Rôle de l'espace, valeur par défaut de `DIPLOME_ROLES_SIGNATURE_DIRECTION`. */
export const ROLES_ESPACE_DIRECTION = ["DIRECTEUR_GENERAL"] as const;

/** Miroir de la limite de RejetDto (API). */
export const MOTIF_REFUS_MAX = 500;

/** Statut d'un diplôme qui attend la signature de la direction. */
export const STATUT_A_SIGNER: StatutDiplome = "SIGNE_DEPARTEMENT";

const NEUTRE = "bg-status-neutral/10 text-status-neutral";
const FAVORABLE = "bg-status-green/10 text-status-green";
const DEFAVORABLE = "bg-status-red/10 text-status-red";

/** États dits du point de vue de la direction : ce qu'on attend d'elle. */
export const DIPLOME_DIRECTION_BADGES: Record<StatutDiplome, { label: string; className: string }> = {
  SIGNE_DEPARTEMENT: { label: "À signer", className: "bg-status-orange/10 text-status-orange" },
  ELABORE: { label: "Attend le département", className: NEUTRE },
  SIGNE_DIRECTION: { label: "Signé, à remettre", className: FAVORABLE },
  DELIVRE: { label: "Délivré", className: FAVORABLE },
  REJETE: { label: "Rejeté", className: DEFAVORABLE },
  ANNULE: { label: "Annulé", className: DEFAVORABLE },
};

export const STATUTS_DIPLOME = Object.keys(DIPLOME_DIRECTION_BADGES) as StatutDiplome[];
