import { ROLES_ESPACE_MESSAGES } from "@/app/messages/_lib/messages";

/** Valeurs par défaut de `LABORATOIRES_ROLES_GESTION` et `LABORATOIRES_ROLES_LECTURE` (API). */
const ROLES_GESTION: readonly string[] = ["DGA_ETUDES"];
/** Rôles qui voient tous les laboratoires, donc toujours l'espace dans leur menu. */
export const ROLES_CONSULTATION_LABORATOIRES: readonly string[] = [...ROLES_GESTION, "DIRECTEUR_GENERAL"];
/** Tout le personnel entre : un responsable garde son rôle, l'API ne lui montre que son laboratoire. */
export const ROLES_ESPACE_LABORATOIRES = ROLES_ESPACE_MESSAGES;
export const gereLaboratoires = (roles: readonly string[] = []) => ROLES_GESTION.some((r) => roles.includes(r));

export const API_LABORATOIRES = "/laboratoires";
export const PAGE_LABORATOIRES = "/laboratoires";
export const pageLaboratoire = (id: string) => `${PAGE_LABORATOIRES}/${id}`;

/** Miroirs des limites de laboratoires.dto.ts (API). */
export const LIBELLE_MAX = 200;
export const TEXTE_MAX = 500;
export const OBSERVATIONS_SEANCE_MAX = 1000;
export const QUANTITE_EQUIPEMENT_MAX = 100_000;
export const EFFECTIF_MAX = 1000;
export const CONSOMMATIONS_MAX = 50;

/** « 2,5 » → « 2.5 » ; `null` si ce n'est pas un nombre positif à trois décimales au plus. */
export function lireQuantite(saisie: string): string | null {
  const quantite = saisie.replace(/\s/g, "").replace(",", ".");
  return /^\d{1,9}(\.\d{1,3})?$/.test(quantite) && Number(quantite) > 0 ? quantite : null;
}
export const QUANTITE_ATTENDUE = "Nombre positif attendu, trois décimales au plus. Exemple : 2,5";

/** « 2.5 », « L » → « 2,5 L ». L'API garde trois décimales au plus. */
export const formatQuantite = (quantite: string, unite: string) =>
  `${Number(quantite).toLocaleString("fr-FR", { maximumFractionDigits: 3 })} ${unite}`;
