import { CheckCircle2, FileClock, Inbox } from "lucide-react";
import type { Compteur } from "@/components/GroupeCompteurs";
import {
  BADGE_A_FAIRE,
  BADGE_DEFAVORABLE,
  BADGE_FAVORABLE,
  BADGE_NEUTRE,
} from "@/components/diplomes/signataire";
import type { EvenementMandat, Liquidation, StatutMandat } from "@/lib/types/liquidations";
import { VUE_A_TRAITER } from "./engagements";

export const PAGE_LIQUIDATIONS = "/finance/liquidations";
export const API_LIQUIDATIONS = "/liquidations-depense";

/**
 * Valeurs par défaut de `LIQUIDATION_ROLES_*`
 * (apps/api/src/finance/liquidations/liquidations.config.ts). La Direction
 * n'y figure pas ; `ADMIN` lit par l'API, sans accès à cet espace.
 */
export const ROLES_LIQUIDATIONS = ["DAF", "CONTROLEUR_FINANCIER", "AGENT_COMPTABLE"];
const a = (role: string) => (roles: readonly string[]) => roles.includes(role);
export const litLiquidations = (roles: readonly string[]) => ROLES_LIQUIDATIONS.some((r) => roles.includes(r));
export const peutLiquider = a("DAF");
export const suitMandats = a("AGENT_COMPTABLE");

/** Miroirs des limites de CreerLiquidationDto, PayerMandatDto et AnnulerMandatDto. */
export const TEXTE_LIQUIDATION_MAX = 1000;
export const REFERENCE_PAIEMENT_MAX = 100;

export const STATUT_MANDAT_LABELS: Record<StatutMandat, string> = {
  EN_PREPARATION: "Mandat en préparation",
  PRET_A_PAYER: "Prêt à payer",
  PAYE: "Payé",
  ANNULE: "Annulé",
};
export const STATUTS_MANDAT = Object.keys(STATUT_MANDAT_LABELS) as StatutMandat[];

/** Le mandat peut encore être payé ou annulé. */
export const estEnCours = (statut: StatutMandat) => statut === "EN_PREPARATION" || statut === "PRET_A_PAYER";

export function badgeMandat(statut: StatutMandat, roles: readonly string[]) {
  const className =
    statut === "PAYE"
      ? BADGE_FAVORABLE
      : statut === "ANNULE"
        ? BADGE_DEFAVORABLE
        : suitMandats(roles)
          ? BADGE_A_FAIRE
          : BADGE_NEUTRE;
  return { label: STATUT_MANDAT_LABELS[statut], className };
}

const COMPTEURS: Compteur[] = [
  { statut: "EN_PREPARATION", label: "Mandats en préparation", icon: FileClock, lien: "Voir les mandats" },
  { statut: "PRET_A_PAYER", label: "Prêts à payer", icon: CheckCircle2, lien: "Voir les mandats" },
].map((c) => ({ ...c, source: { api: API_LIQUIDATIONS, params: { statutMandat: c.statut } } }));

/** Mandats en cours ; pour l'agence comptable, d'abord le total de ce qui l'attend. */
export function compteursLiquidations(roles: readonly string[]): Compteur[] {
  if (!suitMandats(roles)) return COMPTEURS;
  return [
    {
      statut: VUE_A_TRAITER,
      label: "À traiter par vous",
      icon: Inbox,
      lien: "Voir les mandats à traiter",
      source: { api: API_LIQUIDATIONS, params: { aTraiter: "true" } },
    },
    ...COMPTEURS,
  ];
}

const ACTION_LABELS: Record<EvenementMandat["action"], string> = {
  CREATION: "Liquidation établie, mandat à préparer",
  PRET_A_PAYER: "Mandat prêt à payer",
  PAIEMENT: "Paiement enregistré",
  ANNULATION: "Mandat annulé",
};

export const etapesMandat = (historique: EvenementMandat[]) =>
  historique.map((h) => ({ label: ACTION_LABELS[h.action], le: h.createdAt, par: h.acteur, detail: h.motif }));

// ── Reste à liquider ───────────────────────────────────────────────────────

/** Montant en centimes : au plus quinze chiffres, donc un entier exact. */
const centimes = (montant: string) => {
  const [entier, decimales = ""] = montant.split(".");
  return Number(entier + decimales.padEnd(2, "0").slice(0, 2));
};

/** Montant engagé moins les liquidations non annulées ; l'API le recontrôle à la création. */
export function resteALiquider(montantEngage: string, liquidations: Liquidation[]): string {
  const reste = liquidations
    .filter((l) => l.mandat.statut !== "ANNULE")
    .reduce((r, l) => r - centimes(l.montant), centimes(montantEngage));
  const chiffres = String(Math.max(reste, 0)).padStart(3, "0");
  return `${chiffres.slice(0, -2)}.${chiffres.slice(-2)}`;
}

export const depasse = (montant: string, plafond: string) => centimes(montant) > centimes(plafond);
export const estNul = (montant: string) => centimes(montant) === 0;
