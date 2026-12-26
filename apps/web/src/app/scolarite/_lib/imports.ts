import { ApiError } from "@/lib/api";
import { fetchAvecSession } from "@/lib/session";
import type { DepotImport, ImportParcoursup, StatutImport, StatutLigne } from "@/lib/types/imports-parcoursup";

export const PAGE_IMPORTS = "/scolarite/imports";

/** Miroir de MotifImportParcoursupDto. */
export const MOTIF_IMPORT_MAX = 500;

/** Seule la Scolarité dépose et valide ; `ADMIN` consulte (`@Roles` du contrôleur). */
export function peutImporter(roles: string[]): boolean {
  return roles.includes("SCOLARITE");
}

const ATTENTE = "bg-status-orange/10 text-status-orange";
const NEUTRE = "bg-status-neutral/10 text-status-neutral";
const VALIDE = "bg-status-green/10 text-status-green";

export const IMPORT_BADGES: Record<StatutImport, { label: string; className: string }> = {
  A_VALIDER: { label: "À valider", className: ATTENTE },
  EN_COURS: { label: "Création à terminer", className: ATTENTE },
  TERMINE: { label: "Terminé", className: VALIDE },
  ABANDONNE: { label: "Abandonné", className: NEUTRE },
};

/** Sort d'une ligne : libellé au singulier (badge) et au pluriel (bilan). */
export const LIGNES: Record<StatutLigne, { label: string; pluriel: string; className: string }> = {
  A_CREER: { label: "Nouvel étudiant", pluriel: "Nouveaux étudiants", className: ATTENTE },
  A_RATTACHER: { label: "Étudiant connu", pluriel: "Étudiants connus", className: ATTENTE },
  DOUBLON: { label: "Doublon", pluriel: "Doublons", className: NEUTRE },
  REJETEE: { label: "Refusée", pluriel: "Refusées", className: "bg-status-red/10 text-status-red" },
  ECARTEE: { label: "Écartée", pluriel: "Écartées", className: NEUTRE },
  IMPORTEE: { label: "Importée", pluriel: "Importées", className: VALIDE },
};

export const STATUTS_IMPORT = Object.keys(IMPORT_BADGES) as StatutImport[];
export const STATUTS_LIGNE = Object.keys(LIGNES) as StatutLigne[];

/** Données lues dans le fichier, dans l'ordre de CHAMPS_IMPORT (API). */
export const DONNEES: Record<string, string> = {
  ine: "INE",
  nom: "Nom",
  prenom: "Prénom",
  email: "Adresse e-mail",
  dateNaissance: "Date de naissance",
  telephone: "Téléphone",
  classe: "Code de la classe",
};

/** Lignes qui donneront un dossier. */
export const aImporter = (i: Pick<ImportParcoursup, "bilan">) => i.bilan.A_CREER + i.bilan.A_RATTACHER;

/** Une valeur refusée est gardée telle qu'elle est écrite dans le fichier. */
export const dateDuFichier = (d: string) => d.replace(/^(\d{4})-(\d{2})-(\d{2})$/, "$3/$2/$1");

/** Dépôt et analyse — POST /imports-parcoursup (multipart). Le même fichier envoyé deux fois n'a qu'un import. */
export async function deposerImport(
  fichier: File,
  champs: { anneeId: string; classeParDefautId?: string },
  token: string,
): Promise<DepotImport> {
  const corps = new FormData();
  corps.append("anneeId", champs.anneeId);
  if (champs.classeParDefautId) corps.append("classeParDefautId", champs.classeParDefautId);
  corps.append("fichier", fichier);
  const res = await fetchAvecSession("/imports-parcoursup", { method: "POST", body: corps }, token);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data.message ?? res.statusText);
  return data;
}
