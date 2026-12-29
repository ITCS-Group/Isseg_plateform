import { FileSearch, FileSignature, Inbox, Undo2, Wallet } from "lucide-react";
import type { Compteur } from "@/components/GroupeCompteurs";
import {
  BADGE_A_FAIRE,
  BADGE_DEFAVORABLE,
  BADGE_FAVORABLE,
  BADGE_NEUTRE,
} from "@/components/diplomes/signataire";
import type {
  ActionEngagement,
  EngagementDetail,
  EvenementEngagement,
  StatutEngagement,
} from "@/lib/types/engagements";

export const PAGE_ENGAGEMENTS = "/finance/engagements";

/**
 * Rôles attendus à chaque statut, valeurs par défaut de `ENGAGEMENT_ROLES_*`
 * (apps/api/src/finance/engagements/engagements.config.ts).
 */
const ROLES_CONSTITUTION = ["DAF"];
const ROLES_ATTENDUS: Partial<Record<StatutEngagement, readonly string[]>> = {
  BROUILLON: ROLES_CONSTITUTION,
  REJETE: ROLES_CONSTITUTION,
  SOUMIS_CONTROLE: ["CONTROLEUR_FINANCIER"],
  VISE: ["DIRECTEUR_GENERAL"],
  SIGNE: ["AGENT_COMPTABLE"],
};

/** Tous les acteurs de la chaîne lisent tous les dossiers ; `ADMIN` n'y a aucun accès. */
export const ROLES_ESPACE_FINANCE: readonly string[] = Object.values(ROLES_ATTENDUS)
  .flat()
  .filter((role, i, tous) => tous.indexOf(role) === i);

export const peutConstituer = (roles: readonly string[]) => ROLES_CONSTITUTION.some((r) => roles.includes(r));

/** Le dossier attend une action d'un des rôles. */
export const estAttendu = (statut: StatutEngagement, roles: readonly string[]) =>
  !!ROLES_ATTENDUS[statut]?.some((r) => roles.includes(r));

/** Le contenu et les pièces se modifient encore. */
export const estModifiable = (statut: StatutEngagement) => statut === "BROUILLON" || statut === "REJETE";

export const STATUT_ENGAGEMENT_LABELS: Record<StatutEngagement, string> = {
  BROUILLON: "Brouillon",
  SOUMIS_CONTROLE: "Au contrôle financier",
  VISE: "À la signature",
  SIGNE: "À l'agence comptable",
  PRIS_EN_CHARGE: "Pris en charge",
  REJETE: "Rejeté, à corriger",
  ANNULE: "Annulé",
};

export const STATUTS_ENGAGEMENT = Object.keys(STATUT_ENGAGEMENT_LABELS) as StatutEngagement[];

export function badgeEngagement(statut: StatutEngagement, roles: readonly string[]) {
  const className =
    statut === "PRIS_EN_CHARGE"
      ? BADGE_FAVORABLE
      : statut === "REJETE"
        ? BADGE_DEFAVORABLE
        : estAttendu(statut, roles)
          ? BADGE_A_FAIRE
          : BADGE_NEUTRE;
  return { label: STATUT_ENGAGEMENT_LABELS[statut], className };
}

/** Valeur du filtre pour `aTraiter=true` : les dossiers qui attendent les rôles du compte. */
export const VUE_A_TRAITER = "A_TRAITER";

const COMPTEURS_CHAINE: (Compteur & { statut: StatutEngagement })[] = [
  { statut: "SOUMIS_CONTROLE", label: "Au contrôle financier", icon: FileSearch, lien: "Voir les dossiers" },
  { statut: "VISE", label: "À la signature", icon: FileSignature, lien: "Voir les dossiers" },
  { statut: "SIGNE", label: "À l'agence comptable", icon: Wallet, lien: "Voir les dossiers" },
  { statut: "REJETE", label: "Rejetés, à corriger", icon: Undo2, lien: "Voir les dossiers" },
];

/** Ce qui attend le compte, puis où en sont les autres dossiers. */
export function compteursEngagements(roles: readonly string[]): Compteur[] {
  return [
    {
      statut: VUE_A_TRAITER,
      label: "À traiter par vous",
      icon: Inbox,
      lien: "Voir les dossiers à traiter",
      source: { api: "/engagements-depense", params: { aTraiter: "true" } },
    },
    ...COMPTEURS_CHAINE.filter((c) => !estAttendu(c.statut, roles)),
  ];
}

// ── Montants ───────────────────────────────────────────────────────────────

/** Miroir de FORME_MONTANT (API). */
const FORME_MONTANT = /^(?:0|[1-9]\d{0,12})(?:\.\d{1,2})?$/;

/** « 1 500 000,50 » devient « 1500000.50 » ; `null` si l'API refuserait le montant. */
export function lireMontant(saisie: string): string | null {
  const montant = saisie.replace(/\s/g, "").replace(",", ".");
  return FORME_MONTANT.test(montant) && /[1-9]/.test(montant) ? montant : null;
}

/** Chaîne décimale en francs guinéens, sans passer par un nombre flottant. */
export function formatMontant(montant: string): string {
  const [entier, decimales = ""] = montant.split(".");
  const milliers = entier.replace(/\B(?=(\d{3})+$)/g, "\u00a0");
  const reste = /[1-9]/.test(decimales) ? `,${decimales.padEnd(2, "0")}` : "";
  return `${milliers}${reste}\u00a0GNF`;
}

/** Montant de l'API remis dans le champ de saisie. */
export const montantSaisi = (montant: string) => montant.replace(/\.0+$/, "").replace(".", ",");

// ── Décisions ──────────────────────────────────────────────────────────────

interface TextesDecision {
  titre: string;
  intro: string;
  bouton: string;
  portee: string;
  confirmer: string;
  succes: string;
}

/** Étapes qui se décident, et ce que chaque approbation engage. */
export const DECISIONS: Partial<Record<StatutEngagement, TextesDecision>> = {
  SOUMIS_CONTROLE: {
    titre: "Contrôle financier",
    intro: "Vérifiez le contenu et les pièces, puis visez le dossier ou rejetez-le.",
    bouton: "Viser le dossier",
    portee: "Le dossier visé passe à la signature de la Direction.",
    confirmer: "Confirmer le visa",
    succes: "Dossier visé, transmis à la signature.",
  },
  VISE: {
    titre: "Signature de la Direction",
    intro: "Le contrôle financier a visé ce dossier. Signez-le ou rejetez-le.",
    bouton: "Signer le dossier",
    portee: "Le dossier signé passe à l'agence comptable.",
    confirmer: "Confirmer la signature",
    succes: "Dossier signé, transmis à l'agence comptable.",
  },
  SIGNE: {
    titre: "Prise en charge",
    intro: "La Direction a signé ce dossier. Prenez-le en charge ou rejetez-le.",
    bouton: "Prendre en charge",
    portee: "La prise en charge clôt l'engagement. Aucun paiement n'est déclenché.",
    confirmer: "Confirmer la prise en charge",
    succes: "Dossier pris en charge.",
  },
};

const ACTIONS_CONSTITUTION: readonly ActionEngagement[] = ["CREATION", "MODIFICATION", "TRANSMISSION", "ANNULATION"];
const ETAPE_DE_DECISION: Partial<Record<ActionEngagement, StatutEngagement>> = {
  VISA: "SOUMIS_CONTROLE",
  SIGNATURE: "VISE",
  PRISE_EN_CHARGE: "SIGNE",
};

/**
 * Pourquoi l'API refuserait la décision de ce compte malgré son rôle
 * (séparation des rôles) ; `null` s'il peut décider.
 */
export function blocageDecision(d: EngagementDetail, userId: string): string | null {
  const actions = d.historique.filter((h) => h.acteurId === userId);
  if (
    d.createurId === userId ||
    d.pieces.some((p) => p.ajouteParId === userId) ||
    actions.some((h) => ACTIONS_CONSTITUTION.includes(h.action))
  ) {
    return "Vous avez constitué ce dossier : une autre personne doit décider.";
  }
  const autreEtape = actions.some(
    (h) => (h.action === "REJET" ? h.statutAvant : ETAPE_DE_DECISION[h.action]) !== d.statut,
  );
  return autreEtape ? "Vous avez déjà décidé à une autre étape de ce dossier : une autre personne doit décider." : null;
}

// ── Historique ─────────────────────────────────────────────────────────────

const ACTION_LABELS: Record<ActionEngagement, string> = {
  CREATION: "Dossier constitué",
  MODIFICATION: "Dossier modifié",
  TRANSMISSION: "Transmis au contrôle financier",
  VISA: "Visé par le contrôle financier",
  SIGNATURE: "Signé par la Direction",
  PRISE_EN_CHARGE: "Pris en charge par l'agence comptable",
  REJET: "Rejeté",
  ANNULATION: "Annulé",
};

const ETAPE_LABELS: Partial<Record<StatutEngagement, string>> = {
  SOUMIS_CONTROLE: "Rejeté par le contrôle financier",
  VISE: "Rejeté à la signature",
  SIGNE: "Rejeté par l'agence comptable",
};

/** Champs dont la valeur est trop longue, ou n'est qu'un identifiant. */
const CHAMPS_SANS_VALEUR: Record<string, string> = {
  observations: "Observations modifiées",
  typeDepenseId: "Type de dépense modifié",
};
const CHAMPS: Record<string, string> = {
  objet: "Objet",
  beneficiaire: "Bénéficiaire",
  montant: "Montant",
  imputationBudgetaire: "Imputation",
};

function detailModification({ details }: EvenementEngagement): string | null {
  if (details?.operation === "rattachement-piece") return "Rattachement d'une pièce modifié";
  const { avant, apres } = details ?? {};
  if (!apres || typeof apres === "string") return null;
  const ancien = avant && typeof avant === "object" ? avant : {};
  return Object.keys(apres)
    .map((champ) => {
      if (!CHAMPS[champ]) return CHAMPS_SANS_VALEUR[champ] ?? champ;
      const dire = (v: string | null | undefined) => (!v ? "vide" : champ === "montant" ? formatMontant(v) : v);
      return `${CHAMPS[champ]} : ${dire(ancien[champ])} → ${dire(apres[champ])}`;
    })
    .join("\n");
}

export const etapesEngagement = (historique: EvenementEngagement[]) =>
  historique.map((h) => ({
    label: (h.action === "REJET" && h.statutAvant && ETAPE_LABELS[h.statutAvant]) || ACTION_LABELS[h.action],
    le: h.createdAt,
    par: h.acteur,
    detail: h.action === "MODIFICATION" ? detailModification(h) : h.motif,
  }));
