import type { StatutDossier, TypeDossier } from "@/lib/types/inscriptions";

/** Miroir des `@Roles()` de /dossiers-inscription, /etudiants et /pieces-requises. */
export const ROLES_ESPACE_SCOLARITE = ["SCOLARITE", "ADMIN"] as const;

/** La saisie et l'annulation d'une preuve de paiement sont réservées à la Scolarité. */
export function peutSaisirPreuve(roles: string[]): boolean {
  return roles.includes("SCOLARITE");
}

export const STATUT_DOSSIER_LABELS: Record<StatutDossier, string> = {
  BROUILLON: "Brouillon",
  SOUMIS: "Soumis",
  EN_TRAITEMENT: "En traitement",
  INSCRIT: "Inscrit",
  REJETE: "Rejeté",
};

export const STATUT_DOSSIER_STYLES: Record<StatutDossier, string> = {
  BROUILLON: "bg-status-neutral/10 text-status-neutral",
  SOUMIS: "bg-status-orange/10 text-status-orange",
  EN_TRAITEMENT: "bg-status-orange/10 text-status-orange",
  INSCRIT: "bg-status-green/10 text-status-green",
  REJETE: "bg-status-red/10 text-status-red",
};

export const STATUTS_DOSSIER = Object.keys(STATUT_DOSSIER_LABELS) as StatutDossier[];

export const TYPE_DOSSIER_LABELS: Record<TypeDossier, string> = {
  INSCRIPTION: "Première inscription",
  REINSCRIPTION: "Réinscription",
};

export const TYPES_DOSSIER = Object.keys(TYPE_DOSSIER_LABELS) as TypeDossier[];

/** Pièces et transitions sont figées une fois le dossier inscrit ou rejeté. */
export function dossierClos(statut: StatutDossier): boolean {
  return statut === "INSCRIT" || statut === "REJETE";
}

/** Date du jour à Conakry (UTC), au format d'un `<input type="date">`. */
export function aujourdhui(): string {
  return new Date().toISOString().slice(0, 10);
}
