import type {
  PresentationNotes,
  ReponsePresentation,
  SessionNotes,
  StatutCours,
  StatutReclamation,
  TypeEpreuve,
} from "@/lib/types/notes-etudiant";

/** Miroir du `@Roles('ETUDIANT')` des routes de cet espace. */
export const ROLES_ESPACE_ETUDIANT = ["ETUDIANT"] as const;

/** Miroir de TEXTE_PRESENTATION_MAX et de MOTIF_RECLAMATION_MAX (API). */
export const MOTIF_MAX = 2000;

export const EPREUVE_LABELS: Record<TypeEpreuve, string> = {
  CC: "Contrôle continu",
  TP: "Travaux pratiques",
  EXAMEN: "Examen",
  RATTRAPAGE: "Rattrapage",
};

export const SESSION_LABELS: Record<SessionNotes, string> = {
  NORMALE: "Session normale",
  RATTRAPAGE: "Session de rattrapage",
};

const ATTENTE = "bg-status-orange/10 text-status-orange";
const FAVORABLE = "bg-status-green/10 text-status-green";
const DEFAVORABLE = "bg-status-red/10 text-status-red";
const NEUTRE = "bg-status-neutral/10 text-status-neutral";

interface Badge {
  label: string;
  className: string;
}

const REPONSE_BADGES: Record<ReponsePresentation, Badge> = {
  EN_ATTENTE: { label: "À vérifier", className: ATTENTE },
  VALIDE: { label: "Notes validées", className: FAVORABLE },
  CONTESTE: { label: "Notes contestées", className: DEFAVORABLE },
  SANS_REACTION: { label: "Sans réponse", className: NEUTRE },
};

/** Vrai quand l'échéance de réponse est passée : l'API refuse alors toute réponse. */
export function delaiDepasse(p: Pick<PresentationNotes, "echeance">): boolean {
  return Date.now() > new Date(p.echeance).getTime();
}

export function badgePresentation(p: Pick<PresentationNotes, "reponse" | "echeance">): Badge {
  if (p.reponse === "EN_ATTENTE" && delaiDepasse(p)) return { label: "Délai dépassé", className: NEUTRE };
  return REPONSE_BADGES[p.reponse];
}

export const RECLAMATION_BADGES: Record<StatutReclamation, Badge> = {
  DEPOSEE: { label: "En cours d'examen", className: ATTENTE },
  FONDEE: { label: "Acceptée, correction à venir", className: FAVORABLE },
  NON_FONDEE: { label: "Rejetée", className: DEFAVORABLE },
  CORRIGEE: { label: "Notes corrigées", className: FAVORABLE },
};

export const COURS_BADGES: Record<StatutCours, Badge> = {
  EN_ATTENTE: { label: "En attente", className: ATTENTE },
  INCOMPLET: { label: "Incomplet", className: ATTENTE },
  VALIDE: { label: "Validé", className: FAVORABLE },
  NON_VALIDE: { label: "Non validé", className: DEFAVORABLE },
};

/** Nombre au format français, deux décimales au plus ; tiret si absent. */
export function formatNombre(valeur: number | null | undefined): string {
  if (valeur === null || valeur === undefined) return "—";
  return valeur.toLocaleString("fr-FR", { maximumFractionDigits: 2 });
}

export function formatNote(note: number | null | undefined): string {
  return note === null || note === undefined ? "—" : `${formatNombre(note)} / 20`;
}
