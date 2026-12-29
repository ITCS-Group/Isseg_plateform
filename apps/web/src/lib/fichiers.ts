import { suivreAction } from "./actions-en-cours";
import { ApiError } from "./api";
import { fetchAvecSession } from "./session";

/** Types acceptés par défaut par l'API (STORAGE_TYPES_AUTORISES) ; elle reste seule juge. */
export const TYPES_FICHIER_ACCEPTES = "application/pdf,image/jpeg,image/png";

// Miroir partiel de FichierResponseDto (apps/api/src/storage/dto/fichier.response.dto.ts)
export interface FichierDepose {
  id: string;
  nomOriginal: string;
}

async function erreurApi(res: Response): Promise<ApiError> {
  const data = await res.json().catch(() => ({}));
  return new ApiError(res.status, data.message ?? res.statusText);
}

/**
 * Dépose un fichier pour un objet métier — POST /fichiers (multipart). Le
 * fichier n'est rattaché qu'ensuite, par la route du module concerné. Pas de
 * nouvel essai automatique : chaque dépôt est conservé côté serveur. Sans
 * `cible` quand l'objet n'existe pas encore (pièce d'un message à envoyer).
 */
export async function deposerFichier(
  fichier: File,
  cible: { entity: string; entityId: string } | null,
  token: string,
): Promise<FichierDepose> {
  const corps = new FormData();
  if (cible) {
    corps.append("entity", cible.entity);
    corps.append("entityId", cible.entityId);
  }
  corps.append("fichier", fichier);
  const res = await fetchAvecSession("/fichiers", { method: "POST", body: corps }, token);
  if (!res.ok) throw await erreurApi(res);
  return res.json();
}

/**
 * Télécharge un fichier — GET /fichiers/:id/contenu. Un simple lien ne suffit
 * pas : la route exige le jeton. Sans cookie, car le stockage distant répond
 * par une redirection vers une URL signée d'un autre domaine, que le
 * navigateur refuserait avec des identifiants.
 */
export function telechargerFichier(id: string, nom: string, token: string): Promise<void> {
  return suivreAction(() => enregistrerFichier(id, nom, token));
}

async function enregistrerFichier(id: string, nom: string, token: string): Promise<void> {
  const res = await fetchAvecSession(`/fichiers/${id}/contenu`, { credentials: "omit" }, token);
  if (!res.ok) throw await erreurApi(res);
  const url = URL.createObjectURL(await res.blob());
  const lien = document.createElement("a");
  lien.href = url;
  lien.download = nom;
  document.body.appendChild(lien);
  lien.click();
  lien.remove();
  // Laisse au navigateur le temps de lire l'URL avant de la libérer.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
