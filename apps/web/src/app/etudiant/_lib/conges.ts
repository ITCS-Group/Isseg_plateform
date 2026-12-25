import { formatDate } from "@/app/admin/referentiels/_lib/referentiels";
import type { Conge, StatutConge } from "@/lib/types/conges-etudiant";

/** Miroir du défaut de CONGE_MOTIFS ; un code ajouté par configuration s'affiche tel quel, lisible. */
export const MOTIFS_CONGE: Record<string, string> = {
  MALADIE: "Maladie",
  VOYAGE: "Voyage",
  DOUBLE_INSCRIPTION: "Double inscription",
  ACCIDENT: "Accident",
};

export function libelleMotif(code: string): string {
  const texte = code.toLowerCase().replace(/_/g, " ");
  return MOTIFS_CONGE[code] ?? texte.charAt(0).toUpperCase() + texte.slice(1);
}

export const CONGE_BADGES: Record<StatutConge, { label: string; className: string }> = {
  EN_INSTRUCTION: { label: "En cours d'examen", className: "bg-status-orange/10 text-status-orange" },
  ACCORDE: { label: "Accordé", className: "bg-status-green/10 text-status-green" },
  REFUSE: { label: "Refusé", className: "bg-status-red/10 text-status-red" },
  ANNULE: { label: "Annulé", className: "bg-status-neutral/10 text-status-neutral" },
};

export function periodeConge(c: Pick<Conge, "dateDebut" | "dateFin" | "dureeJours">): string {
  return `Du ${formatDate(c.dateDebut)} au ${formatDate(c.dateFin)} (${c.dureeJours} jour${c.dureeJours > 1 ? "s" : ""})`;
}
