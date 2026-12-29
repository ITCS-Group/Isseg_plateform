import { Coins, FileEdit } from "lucide-react";
import type { Compteur } from "@/components/GroupeCompteurs";
import {
  BADGE_A_FAIRE,
  BADGE_DEFAVORABLE,
  BADGE_FAVORABLE,
  BADGE_NEUTRE,
} from "@/components/diplomes/signataire";
import type {
  EvenementOrdreRecettes,
  OrdreRecettesDetail,
  OrigineRecette,
  StatutOrdreRecettes,
} from "@/lib/types/recettes";

export const PAGE_RECETTES = "/finance/recettes";
export const API_RECETTES = "/ordres-recettes";

/**
 * Valeurs par défaut de `RECETTES_ROLES_*`
 * (apps/api/src/finance/recettes/recettes.config.ts). Tous les rôles de
 * l'espace Finance lisent les ordres.
 */
export const saisitRecettes = (roles: readonly string[]) => roles.includes("DAF");
export const recouvreRecettes = (roles: readonly string[]) => roles.includes("AGENT_COMPTABLE");

/** Miroirs des limites des DTO de l'API. */
export const LIMITES_RECETTE = {
  objet: 500,
  debiteur: 300,
  imputation: 100,
  observations: 1000,
  reference: 200,
  motif: 1000,
  exerciceMin: 2000,
  exerciceMax: 2100,
};

export const ORIGINE_LABELS: Record<OrigineRecette, string> = {
  SUBVENTION_ETAT: "Subvention de l'État",
  AUTRE: "Autre recette",
};
export const ORIGINES = Object.keys(ORIGINE_LABELS) as OrigineRecette[];

export const STATUT_RECETTE_LABELS: Record<StatutOrdreRecettes, string> = {
  BROUILLON: "Brouillon",
  EMIS: "Émis, à recouvrer",
  RECOUVRE: "Recouvré",
  ANNULE: "Annulé",
};
export const STATUTS_RECETTE = Object.keys(STATUT_RECETTE_LABELS) as StatutOrdreRecettes[];

/** L'API joint des pièces, et annule, tant que la recette n'est ni recouvrée ni annulée. */
export const estOuvert = (statut: StatutOrdreRecettes) => statut === "BROUILLON" || statut === "EMIS";

const attend = (statut: StatutOrdreRecettes, roles: readonly string[]) =>
  statut === "BROUILLON" ? saisitRecettes(roles) : statut === "EMIS" && recouvreRecettes(roles);

export function badgeRecette(statut: StatutOrdreRecettes, roles: readonly string[]) {
  const className =
    statut === "RECOUVRE"
      ? BADGE_FAVORABLE
      : statut === "ANNULE"
        ? BADGE_DEFAVORABLE
        : attend(statut, roles)
          ? BADGE_A_FAIRE
          : BADGE_NEUTRE;
  return { label: STATUT_RECETTE_LABELS[statut], className };
}

export const COMPTEURS_RECETTES: Compteur[] = [
  { statut: "EMIS", label: "Émis, à recouvrer", icon: Coins, lien: "Voir les ordres" },
  { statut: "BROUILLON", label: "Brouillons", icon: FileEdit, lien: "Voir les ordres" },
];

/** Séparation des rôles : qui a saisi, modifié ou émis l'ordre n'en constate pas le recouvrement. */
export const aSaisi = (ordre: OrdreRecettesDetail, userId: string) =>
  ordre.createurId === userId ||
  ordre.historique.some(
    (h) => h.acteurId === userId && ["CREATION", "MODIFICATION", "EMISSION"].includes(h.action),
  );

const ACTION_LABELS: Record<EvenementOrdreRecettes["action"], string> = {
  CREATION: "Ordre saisi",
  MODIFICATION: "Ordre modifié",
  EMISSION: "Ordre émis",
  RECOUVREMENT: "Recouvrement constaté",
  ANNULATION: "Ordre annulé",
};

const CHAMP_LABELS: Record<string, string> = {
  objet: "objet",
  origine: "origine",
  debiteur: "partie versante",
  montant: "montant",
  exercice: "exercice",
  imputationBudgetaire: "imputation",
  observations: "observations",
};

export const etapesRecette = (historique: EvenementOrdreRecettes[]) =>
  historique.map((h) => {
    const champs = Object.keys(h.details?.apres ?? {}).map((c) => CHAMP_LABELS[c] ?? c);
    return {
      label: ACTION_LABELS[h.action],
      le: h.createdAt,
      par: h.acteur,
      detail: h.action === "MODIFICATION" && champs.length > 0 ? `Changé : ${champs.join(", ")}` : h.motif,
    };
  });
