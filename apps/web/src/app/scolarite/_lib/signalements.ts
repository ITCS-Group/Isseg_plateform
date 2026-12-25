import type { StatutSignalement, TypeSignalement } from "@/lib/types/signalements";

/**
 * Rôle qui ouvre, transmet et clôt un signalement, valeur par défaut de
 * `SIGNALEMENT_ROLES_INSTRUCTION` ; `ADMIN` consulte seulement.
 */
export function peutInstruireSignalements(roles: string[]): boolean {
  return roles.includes("SCOLARITE");
}

/** Miroir des limites de TransmettreSignalementDto et CloreSignalementDto (API). */
export const DESTINATAIRE_MAX = 200;
export const COMMENTAIRE_MAX = 1000;
export const MOTIF_CLOTURE_MAX = 500;

export const STATUT_SIGNALEMENT_LABELS: Record<StatutSignalement, string> = {
  OUVERT: "À traiter",
  TRANSMIS: "Transmis",
  CLOS: "Clos",
};

export const STATUTS_SIGNALEMENT = Object.keys(STATUT_SIGNALEMENT_LABELS) as StatutSignalement[];

/** Point de vue de l'agent : un signalement transmis attend encore une réponse. */
export const SIGNALEMENT_SCOLARITE_BADGES: Record<StatutSignalement, { label: string; className: string }> = {
  OUVERT: { label: "À traiter", className: "bg-status-orange/10 text-status-orange" },
  TRANSMIS: { label: "Transmis, à clore", className: "bg-status-orange/10 text-status-orange" },
  CLOS: { label: "Clos", className: "bg-status-neutral/10 text-status-neutral" },
};

export const TYPE_SIGNALEMENT_LABELS: Record<TypeSignalement, string> = {
  ETAT_CIVIL: "État civil",
  BOURSE: "Bourse",
};

export const TYPES_SIGNALEMENT = Object.keys(TYPE_SIGNALEMENT_LABELS) as TypeSignalement[];
