import { RotateCcw } from "lucide-react";
import type { Compteur } from "@/components/GroupeCompteurs";
import {
  BADGE_A_FAIRE,
  BADGE_DEFAVORABLE,
  BADGE_FAVORABLE,
  BADGE_NEUTRE,
} from "@/components/diplomes/signataire";
import type { Abandon, Reprise, RepriseLigne, StatutAbandon } from "@/lib/types/abandons";
import { DECISION_LABELS } from "@/app/scolarite/_lib/conges";

/** Code du circuit (apps/api/src/circuits/circuits.definitions.ts). */
export const CIRCUIT_REPRISE = "REPRISE_COURS";

export const PAGE_ABANDONS_SCOLARITE = "/scolarite/abandons";
export const PAGE_ABANDONS_ETUDIANT = "/etudiant/abandons";
export const PAGE_REPRISES_PEDAGOGIE = "/pedagogie/reprises";
export const PAGE_REPRISES_COURRIER = "/courrier/reprises";

/** Avis des chefs, décision de la DGA Études (rôles par défaut du circuit). */
export const ROLES_REPRISES_PEDAGOGIE = ["CHEF_SECTION", "CHEF_DEPARTEMENT", "DGA_ETUDES"];
/** Valeur par défaut de `CIRCUITS_ROLES_SUIVI` : ces rôles lisent toutes les demandes. */
export const ROLES_SUIVI_REPRISES = ["SECRETARIAT_CENTRAL", "DGA_ETUDES"];

/** Demandes dont l'étape en cours revient au compte. */
export const A_TRAITER = "A_TRAITER";
export const COMPTEURS_REPRISES: Compteur[] = [
  {
    statut: A_TRAITER,
    label: "Reprises à traiter",
    icon: RotateCcw,
    lien: "Voir les demandes de reprise",
    source: { api: "/circuits/a-traiter", params: { circuit: CIRCUIT_REPRISE } },
  },
];

export const ABANDON_BADGES: Record<StatutAbandon, { label: string; className: string }> = {
  CONSTATE: { label: "Abandon constaté", className: BADGE_NEUTRE },
  REPRISE_DEMANDEE: { label: "Reprise demandée", className: BADGE_A_FAIRE },
  REPRISE_ACCORDEE: { label: "Reprise accordée", className: BADGE_FAVORABLE },
  REPRISE_REFUSEE: { label: "Reprise refusée", className: BADGE_DEFAVORABLE },
};
export const STATUTS_ABANDON = Object.keys(ABANDON_BADGES) as StatutAbandon[];

export function badgeReprise(r: Pick<RepriseLigne, "statut" | "issue" | "enRetard">) {
  if (r.statut === "ANNULE") return { label: "Retirée", className: BADGE_NEUTRE };
  // La décision ne prend effet qu'à la fin du circuit : d'ici là, elle se lit dans les étapes.
  if (r.statut === "TERMINE") {
    return r.issue === "ACCORDE"
      ? { label: "Accordée", className: BADGE_FAVORABLE }
      : { label: "Refusée", className: BADGE_DEFAVORABLE };
  }
  return r.enRetard
    ? { label: "En retard", className: BADGE_DEFAVORABLE }
    : { label: "En cours", className: BADGE_A_FAIRE };
}

interface Evenement {
  label: string;
  le: string;
  detail?: string | null;
}

/** Étapes d'une demande ; `pourEtudiant` ne montre que le commentaire de la décision, pas ceux des avis. */
export function etapesReprise(r: Reprise, pourEtudiant = false): Evenement[] {
  return [
    { label: "Demande de reprise déposée", le: r.createdAt },
    ...r.decisions.map((d) => {
      const etape = r.etapes.find((e) => e.code === d.etapeCode);
      const suite = d.decision === "FAIT" ? "" : ` : ${DECISION_LABELS[d.decision].toLowerCase()}`;
      return {
        label: `${etape?.libelle ?? d.etapeCode}${suite}`,
        le: d.createdAt,
        detail: pourEtudiant && etape?.nature !== "DECISION" ? null : d.commentaire,
      };
    }),
    ...(r.statut === "ANNULE" && r.closLe
      ? [{ label: "Demande retirée", le: r.closLe, detail: r.motifAnnulation }]
      : []),
  ];
}

/** Étapes d'un abandon ; sans le détail de la demande (réservé à qui y prend part), ses seules dates. */
export function etapesAbandon(a: Abandon, reprise: Reprise | null, pourEtudiant = false): Evenement[] {
  const constat = { label: "Abandon constaté", le: a.dateConstat };
  const decision = a.dateDecisionReprise
    ? [
        {
          label: a.statut === "REPRISE_ACCORDEE" ? "Reprise accordée" : "Reprise refusée",
          le: a.dateDecisionReprise,
        },
      ]
    : [];
  if (reprise) {
    // Un recours suit un premier refus, dont l'abandon ne garde que la date.
    const refusAnterieur = decision.filter((d) => d.le < reprise.createdAt);
    return [constat, ...refusAnterieur, ...etapesReprise(reprise, pourEtudiant)];
  }
  const demande = a.dateDemandeReprise
    ? [
        {
          label: a.statut === "CONSTATE" ? "Reprise demandée, puis demande retirée" : "Reprise demandée",
          le: a.dateDemandeReprise,
        },
      ]
    : [];
  return [constat, ...[...demande, ...decision].sort((x, y) => x.le.localeCompare(y.le))];
}
