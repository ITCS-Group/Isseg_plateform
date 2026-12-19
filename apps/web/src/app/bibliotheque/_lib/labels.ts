import type {
  StatutEmprunt,
  StatutOuvrage,
  TypeAbonne,
  TypeDocumentAcademique,
} from "@/lib/types/bibliotheque";

export const STATUT_OUVRAGE_LABELS: Record<StatutOuvrage, string> = {
  DISPONIBLE: "Disponible",
  EMPRUNTE: "Emprunté",
  RESERVE: "Réservé",
  EN_MAINTENANCE: "En maintenance",
  PERDU: "Perdu",
};

export const STATUT_OUVRAGE_STYLES: Record<StatutOuvrage, string> = {
  DISPONIBLE: "bg-status-green/10 text-status-green",
  EMPRUNTE: "bg-status-orange/10 text-status-orange",
  RESERVE: "bg-status-orange/10 text-status-orange",
  EN_MAINTENANCE: "bg-status-neutral/10 text-status-neutral",
  PERDU: "bg-status-red/10 text-status-red",
};

export const STATUT_EMPRUNT_LABELS: Record<StatutEmprunt, string> = {
  EN_COURS: "En cours",
  RETOURNE: "Retourné",
  EN_RETARD: "En retard",
  PERDU: "Perdu",
};

export const STATUT_EMPRUNT_STYLES: Record<StatutEmprunt, string> = {
  EN_COURS: "bg-status-orange/10 text-status-orange",
  RETOURNE: "bg-status-green/10 text-status-green",
  EN_RETARD: "bg-status-red/10 text-status-red",
  PERDU: "bg-status-red/10 text-status-red",
};

export const TYPE_ABONNE_LABELS: Record<TypeAbonne, string> = {
  ETUDIANT_L1_L2: "Étudiant L1-L2",
  ETUDIANT_L3_M2: "Étudiant L3-M2",
  ENSEIGNANT: "Enseignant",
  PERSONNEL_ADMIN: "Personnel administratif",
};

export const TYPE_DOCUMENT_LABELS: Record<TypeDocumentAcademique, string> = {
  THESE: "Thèse",
  MEMOIRE_LICENCE: "Mémoire de licence",
  MEMOIRE_MASTER: "Mémoire de master",
};

/** Date ISO → "18/12/2026" ; "—" si absente. */
export function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("fr-FR");
}

/** Montant en francs guinéens, sans décimales. */
export function formatGnf(montant: number): string {
  return `${Math.round(montant).toLocaleString("fr-FR")} GNF`;
}

/** "a, b , c" → ["a", "b", "c"] (entrées vides ignorées). */
export function splitList(value: string): string[] {
  return value
    .split(",")
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Contrôle de forme uniquement (le backend exige un UUID v4 et reste juge). */
export function isUuid(value: string): boolean {
  return UUID_PATTERN.test(value.trim());
}

/** N'expose comme lien que les URL http(s) — évite tout schéma `javascript:`. */
export function isSafeHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}
