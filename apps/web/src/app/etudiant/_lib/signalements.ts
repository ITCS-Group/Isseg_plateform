import type { Signalement, StatutSignalement } from "@/lib/types/signalements";

/** Miroir des limites de ContenuSignalementDto (API). */
export const DESCRIPTION_MAX = 2000;
export const VALEUR_MAX = 200;

/** Miroir du défaut de SIGNALEMENT_ETAT_CIVIL_CHAMPS ; l'API reste seule juge des champs admis. */
export const CHAMPS_ETAT_CIVIL: Record<string, string> = {
  NOM: "Nom",
  PRENOM: "Prénom",
  DATE_NAISSANCE: "Date de naissance",
  LIEU_NAISSANCE: "Lieu de naissance",
  SEXE: "Sexe",
  NATIONALITE: "Nationalité",
};

export const libelleChamp = (champ: string): string => CHAMPS_ETAT_CIVIL[champ] ?? champ;

export function titreSignalement(s: Pick<Signalement, "type" | "champ">): string {
  if (s.type === "BOURSE") return "Problème de bourse";
  return s.champ ? `Erreur d'état civil : ${libelleChamp(s.champ).toLowerCase()}` : "Erreur d'état civil";
}

/** « Clos » reste neutre : seul le motif dit si la demande a abouti. */
export const SIGNALEMENT_BADGES: Record<StatutSignalement, { label: string; className: string }> = {
  OUVERT: { label: "Reçu, à traiter", className: "bg-status-orange/10 text-status-orange" },
  TRANSMIS: { label: "Transmis", className: "bg-status-orange/10 text-status-orange" },
  CLOS: { label: "Clos", className: "bg-status-neutral/10 text-status-neutral" },
};
