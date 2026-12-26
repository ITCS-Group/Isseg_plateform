export const PAGE_TYPES_DEPENSE = "/finance/types-depense";

/** Valeur par défaut de `ENGAGEMENT_TYPES_ROLES_GESTION` (apps/api/src/finance/engagements/engagements.config.ts). */
const ROLES_GESTION = ["DAF", "CONTROLEUR_FINANCIER"];

export const peutGererTypes = (roles: readonly string[]) => ROLES_GESTION.some((r) => roles.includes(r));

/** Champs communs à un type de dépense et à une pièce exigée. */
export interface ContenuReference {
  libelle: string;
  description: string | null;
  ordre: number;
  /** Pièce exigée seulement. */
  obligatoire?: boolean;
}

const CHAMPS = ["libelle", "description", "ordre", "obligatoire"] as const;

/** Champs changés à l'écran ; l'API n'ayant pas de version, les autres ne doivent pas écraser ceux d'un collègue. */
export const champsChanges = (avant: ContenuReference, apres: ContenuReference): Partial<ContenuReference> =>
  Object.fromEntries(CHAMPS.filter((c) => apres[c] !== avant[c]).map((c) => [c, apres[c]]));
