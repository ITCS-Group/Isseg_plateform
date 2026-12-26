import {
  BADGE_A_FAIRE,
  BADGE_DEFAVORABLE,
  BADGE_FAVORABLE,
  BADGE_NEUTRE,
} from "@/components/diplomes/signataire";
import type { StatutMarche } from "@/lib/types/marches";

export const PAGE_PLANS = "/marches/plans";
export const API_PLANS = "/plans-passation";

/**
 * Valeurs par défaut de `MARCHES_ROLES_GESTION` et `MARCHES_ROLES_LECTURE`
 * (apps/api/src/finance/marches/marches.config.ts).
 */
export const ROLES_ESPACE_MARCHES: readonly string[] = [
  "RESPONSABLE_MARCHES",
  "DAF",
  "CONTROLEUR_FINANCIER",
  "DIRECTEUR_GENERAL",
  "ADMIN",
];
export const gereMarches = (roles: readonly string[]) => roles.includes("RESPONSABLE_MARCHES");

/** Miroirs des limites des DTO de l'API. */
export const EXERCICE_MIN = 2000;
export const EXERCICE_MAX = 2100;
export const INTITULE_MAX = 200;
export const OBJET_MAX = 500;
export const LIBELLE_MAX = 100;
export const OBSERVATIONS_MAX = 2000;

const STATUTS_MARCHE: Record<StatutMarche, { label: string; className: string }> = {
  PLANIFIE: { label: "Ouvert, à lancer", className: BADGE_NEUTRE },
  EN_PASSATION: { label: "En passation", className: BADGE_A_FAIRE },
  ATTRIBUE: { label: "Attribué", className: BADGE_A_FAIRE },
  EN_EXECUTION: { label: "En exécution", className: BADGE_A_FAIRE },
  CONTROLE: { label: "En contrôle", className: BADGE_A_FAIRE },
  LIQUIDE: { label: "Liquidé", className: BADGE_FAVORABLE },
  INFRUCTUEUX: { label: "Infructueux", className: BADGE_DEFAVORABLE },
  ANNULE: { label: "Annulé", className: BADGE_DEFAVORABLE },
};
export const badgeMarche = (statut: StatutMarche) => STATUTS_MARCHE[statut];
