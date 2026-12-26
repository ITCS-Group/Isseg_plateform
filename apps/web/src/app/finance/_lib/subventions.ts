import { CalendarClock } from "lucide-react";
import type { Compteur } from "@/components/GroupeCompteurs";
import {
  BADGE_A_FAIRE,
  BADGE_DEFAVORABLE,
  BADGE_FAVORABLE,
  BADGE_NEUTRE,
} from "@/components/diplomes/signataire";
import type { EtatSubvention, Subvention } from "@/lib/types/subventions";
import { formatMontant } from "./engagements";

export const PAGE_SUBVENTIONS = "/finance/subventions";
export const API_SUBVENTIONS = "/subventions-trimestrielles";

/**
 * Valeur par défaut de `SUBVENTIONS_ROLES_GESTION`
 * (apps/api/src/finance/recettes/recettes.config.ts). Tous les rôles de
 * l'espace Finance lisent le suivi.
 */
const ROLES_GESTION = ["DAF", "AGENT_COMPTABLE"];
export const gereSubventions = (roles: readonly string[]) => ROLES_GESTION.some((r) => roles.includes(r));

/** Miroirs des limites des DTO de l'API. */
export const EXERCICE_MIN = 2000;
export const EXERCICE_MAX = 2100;
export const TEXTE_SUBVENTION_MAX = 1000;
export const REFERENCE_VERSEMENT_MAX = 200;

const ORDINAUX = ["1er", "2e", "3e", "4e"];
export const nomTrimestre = (trimestre: number) => `${ORDINAUX[trimestre - 1]} trimestre`;

const jour = (date: Date) => date.toISOString().slice(0, 10);
export const debutTrimestre = (exercice: number, t: number) => jour(new Date(Date.UTC(exercice, (t - 1) * 3, 1)));
/** Échéance que l'API retient par défaut ; à confirmer avec la DAF. */
export const finTrimestre = (exercice: number, t: number) => jour(new Date(Date.UTC(exercice, t * 3, 0)));

const ETATS: Record<EtatSubvention, { label: string; className: string }> = {
  A_VENIR: { label: "À venir", className: BADGE_NEUTRE },
  PARTIEL: { label: "Reçue en partie", className: BADGE_A_FAIRE },
  EN_RETARD: { label: "En retard", className: BADGE_DEFAVORABLE },
  RECU: { label: "Reçue", className: BADGE_FAVORABLE },
};

export function badgeSubvention({ etat, joursRetard }: Subvention) {
  const { label, className } = ETATS[etat];
  return { label: etat === "EN_RETARD" ? `En retard de ${joursRetard} j` : label, className };
}

/** Écart attendu − reçu, dit sans signe. */
export const direEcart = (ecart: string) =>
  ecart.startsWith("-")
    ? { label: "Reçu en plus", montant: formatMontant(ecart.slice(1)) }
    : { label: "Reste à recevoir", montant: formatMontant(ecart) };

export const COMPTEURS_SUBVENTIONS: Compteur[] = [
  {
    statut: "EN_RETARD",
    label: "Trimestres en retard",
    icon: CalendarClock,
    lien: "Voir les subventions",
    source: { api: `${API_SUBVENTIONS}/retards`, params: {} },
  },
];
