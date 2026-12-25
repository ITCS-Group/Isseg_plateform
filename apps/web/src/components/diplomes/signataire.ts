import type { StatutDiplome } from "@/lib/types/documents-etudiant";

/** Miroir de la limite de RejetDto (API). */
export const MOTIF_REFUS_MAX = 500;

/** Ce qui distingue les deux signataires d'un diplôme, dont les écrans sont communs. */
export interface Signataire {
  /** Adresse de la liste dans l'espace du signataire. */
  base: string;
  /** Statut d'un diplôme qui attend sa signature, ou son refus. */
  aSigner: StatutDiplome;
  /** Action de l'API : POST /diplomes/:id/<signature>. */
  signature: "signature-departement" | "signature-direction";
  /** États dits de son point de vue, dans l'ordre du filtre. */
  badges: Record<StatutDiplome, { label: string; className: string }>;
  /** Sous le titre de la liste. */
  description: string;
  /** Liste vide, tous statuts confondus. */
  aucun: string;
  /** Ce que la signature engage, relu avant de confirmer. */
  portee: string;
  succes: string;
  /** Affiché tant que le numéro n'est pas attribué. */
  sansNumero: string;
  /** Vrai si l'API lui ouvre le PDF. */
  litPdf: boolean;
}

export const BADGE_A_FAIRE = "bg-status-orange/10 text-status-orange";
export const BADGE_NEUTRE = "bg-status-neutral/10 text-status-neutral";
export const BADGE_FAVORABLE = "bg-status-green/10 text-status-green";
export const BADGE_DEFAVORABLE = "bg-status-red/10 text-status-red";
