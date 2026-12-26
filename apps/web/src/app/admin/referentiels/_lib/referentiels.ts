/**
 * Constantes et utilitaires partagés par les écrans des référentiels
 * académiques (/admin/referentiels/**).
 */

export const REFERENTIELS_BASE = "/admin/referentiels";

export const REFERENTIELS_ROUTES = {
  departements: `${REFERENTIELS_BASE}/departements`,
  sections: `${REFERENTIELS_BASE}/sections`,
  filieres: `${REFERENTIELS_BASE}/filieres`,
  classes: `${REFERENTIELS_BASE}/classes`,
  annees: `${REFERENTIELS_BASE}/annees-universitaires`,
  locaux: `${REFERENTIELS_BASE}/locaux`,
} as const;

/**
 * Rôle autorisé en écriture — miroir de `ROLE_ECRITURE_REFERENTIELS`
 * (apps/api/src/academic/academic.roles.ts). Dans l'espace /admin, c'est aussi
 * le seul rôle autorisé en lecture : SUPER_ADMIN, qui accède à /admin, ne
 * figure pas dans `ROLES_LECTURE_REFERENTIELS` et recevrait un 403.
 */
export const ROLE_ECRITURE_REFERENTIELS = "ADMIN";

/** Taille de page des listes (plafond API : 100). */
export const LIST_PAGE_SIZE = 20;

/** Taille de page des sélecteurs de rattachement. */
export const PICKER_PAGE_SIZE = 10;

/**
 * Niveaux proposés en suggestion : `niveau` est un texte libre en base
 * (CreateClasseDto), ces valeurs ne sont qu'une aide à la saisie.
 */
export const NIVEAUX_SUGGERES = ["L1", "L2", "L3", "M1", "M2"] as const;

/**
 * Motif des codes (département, filière, classe) — miroir du `@Matches` des
 * DTO. Écrit pour l'attribut HTML `pattern` (tiret échappé, compatible avec le
 * drapeau `v` des navigateurs récents).
 */
export const CODE_PATTERN = "[A-Z0-9][A-Z0-9_\\-]*";

export const CODE_HINT = "MAJUSCULES, chiffres, « - » ou « _ ». Doit être unique.";

/**
 * Date affichée au format français. Les dates du référentiel sont stockées à
 * minuit UTC : l'affichage en UTC évite un décalage d'un jour selon le fuseau
 * du navigateur.
 */
export function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("fr-FR", { timeZone: "UTC" });
}

/** Date et heure affichées au format français (fuseau du navigateur). */
export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" });
}

/** Valeur d'un `<input type="date">` (AAAA-MM-JJ) à partir d'une date ISO renvoyée par l'API. */
export function toDateInputValue(iso: string | null | undefined): string {
  return iso ? iso.slice(0, 10) : "";
}

/**
 * Ne conserve que les champs dont la valeur diffère de l'original : le PATCH
 * n'envoie que les modifications réelles, ce qui garde l'historique d'audit
 * (champs modifiés, avant/après) fidèle.
 */
export function changedFields<T extends object>(original: Partial<T>, next: T): Partial<T> {
  const diff: Partial<T> = {};
  for (const key of Object.keys(next) as (keyof T)[]) {
    if (next[key] !== original[key]) diff[key] = next[key];
  }
  return diff;
}
