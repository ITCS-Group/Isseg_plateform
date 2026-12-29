import { formatDate } from "@/app/admin/referentiels/_lib/referentiels";
import type { EtapeMarche, StatutMarche } from "@/lib/types/marches";
import { badgeMarche } from "./plans";

export const PAGE_MARCHES = "/marches";
export const API_MARCHES = "/marches";

/** Miroirs des limites des DTO de l'API. */
export const TITULAIRE_MAX = 300;
export const TEXTE_ETAPE_MAX = 1000;

const ORDRE: Record<StatutMarche, true> = {
  PLANIFIE: true,
  EN_PASSATION: true,
  ATTRIBUE: true,
  EN_EXECUTION: true,
  CONTROLE: true,
  LIQUIDE: true,
  INFRUCTUEUX: true,
  ANNULE: true,
};
export const STATUTS_MARCHE = Object.keys(ORDRE) as StatutMarche[];

/** Une ligne du plan peut porter un nouveau marché après un marché infructueux ou annulé. */
export const permetNouveauMarche = (statut: StatutMarche | undefined) =>
  !statut || statut === "INFRUCTUEUX" || statut === "ANNULE";

interface ActionEtape {
  /** Suite de l'adresse : POST /marches/:id/<route>. */
  route: string;
  bouton: string;
  intro: string;
  confirmer: string;
  fait: string;
  /** Champ de date de l'étape, s'il y en a un. */
  date?: { champ: string; label: string; hint?: string; aujourdhui: boolean };
}

/** Étape suivante de chaque statut en cours. L'attribution demande aussi le titulaire et le montant. */
export const ETAPE_SUIVANTE: Partial<Record<StatutMarche, ActionEtape>> = {
  PLANIFIE: {
    route: "passation",
    bouton: "Lancer la passation",
    intro: "Le marché est ouvert. Lancez la passation quand la mise en concurrence commence.",
    confirmer: "Confirmer le lancement",
    fait: "Passation lancée.",
  },
  EN_PASSATION: {
    route: "attribution",
    bouton: "Attribuer le marché",
    intro: "Enregistrez l'attributaire, ou déclarez la passation infructueuse.",
    confirmer: "Confirmer l'attribution",
    fait: "Marché attribué.",
    date: { champ: "dateAttribution", label: "Date d'attribution", aujourdhui: true },
  },
  ATTRIBUE: {
    route: "execution",
    bouton: "Démarrer l'exécution",
    intro: "Démarrez l'exécution quand le titulaire commence.",
    confirmer: "Confirmer le démarrage",
    fait: "Exécution démarrée.",
    date: {
      champ: "dateFinExecution",
      label: "Fin prévue au contrat",
      hint: "Facultatif. Elle devient l'échéance de l'exécution.",
      aujourdhui: false,
    },
  },
  EN_EXECUTION: {
    route: "reception",
    bouton: "Constater la réception",
    intro: "Constatez la réception quand les travaux, fournitures ou services sont livrés.",
    confirmer: "Confirmer la réception",
    fait: "Réception constatée, marché en contrôle.",
    date: { champ: "dateReception", label: "Date de réception", aujourdhui: true },
  },
  CONTROLE: {
    route: "liquidation",
    bouton: "Clore le marché",
    intro: "Le contrôle est terminé et la dépense liquidée ? Le marché peut être clos.",
    confirmer: "Confirmer la clôture",
    fait: "Marché clos.",
  },
};

const ETAPE_LABELS: Record<StatutMarche, string> = {
  PLANIFIE: "Marché ouvert",
  EN_PASSATION: "Passation lancée",
  ATTRIBUE: "Marché attribué",
  EN_EXECUTION: "Exécution démarrée",
  CONTROLE: "Réception constatée",
  LIQUIDE: "Marché clos",
  INFRUCTUEUX: "Passation infructueuse",
  ANNULE: "Marché annulé",
};

export const etapesMarche = (historique: EtapeMarche[]) =>
  historique.map((h) => ({
    label: ETAPE_LABELS[h.statutApres],
    le: h.createdAt,
    par: h.acteur,
    detail: h.motif ?? h.details?.observations ?? null,
  }));

export const labelMarche = (statut: StatutMarche) => badgeMarche(statut).label;

/** Dernier jour utile : l'API range l'échéance d'un jour à minuit, le lendemain. */
export const formatEcheance = (iso: string) => formatDate(new Date(new Date(iso).getTime() - 1).toISOString());
