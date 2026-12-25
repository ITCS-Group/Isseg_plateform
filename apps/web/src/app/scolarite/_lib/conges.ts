import type {
  CongeScolariteDetail,
  DecisionCircuit,
  InstanceCircuit,
  StatutCongeScolarite,
} from "@/lib/types/conges-scolarite";

/** Rôle qui saisit les demandes, valeur par défaut de `CONGE_ROLES_SAISIE` ; `ADMIN` consulte seulement. */
export function peutSaisirConges(roles: string[]): boolean {
  return roles.includes("SCOLARITE");
}

/** Miroir des limites de CreerCongeDto, AnnulerCongeDto et DeciderEtapeDto (API). */
export const JUSTIFICATION_MAX = 2000;
export const MOTIF_ANNULATION_MAX = 500;
export const COMMENTAIRE_DECISION_MAX = 1000;

const ATTENTE = "bg-status-orange/10 text-status-orange";
const NEUTRE = "bg-status-neutral/10 text-status-neutral";

export const CONGE_SCOLARITE_BADGES: Record<StatutCongeScolarite, { label: string; className: string }> = {
  BROUILLON: { label: "Brouillon", className: NEUTRE },
  EN_INSTRUCTION: { label: "En instruction", className: ATTENTE },
  ACCORDE: { label: "Accordé", className: "bg-status-green/10 text-status-green" },
  REFUSE: { label: "Refusé", className: "bg-status-red/10 text-status-red" },
  ANNULE: { label: "Annulé", className: NEUTRE },
};

export const STATUTS_CONGE = Object.keys(CONGE_SCOLARITE_BADGES) as StatutCongeScolarite[];

/** Étape du circuit CONGE_ACADEMIQUE que la Scolarité traite (apps/api/src/circuits/circuits.definitions.ts). */
export const ETAPE_AVIS_SCOLARITE = "AVIS_SCOLARITE";

/** Sur la fiche, l'étape en cours dit de qui l'on attend une réponse ; la liste ne la connaît pas. */
export function badgeConge(c: Pick<CongeScolariteDetail, "statut" | "circuit">): { label: string; className: string } {
  if (c.statut === "EN_INSTRUCTION" && c.circuit?.etapeEnCours) {
    return c.circuit.etapeEnCours === ETAPE_AVIS_SCOLARITE
      ? { label: "Avis à donner", className: ATTENTE }
      : { label: "Décision attendue", className: ATTENTE };
  }
  return CONGE_SCOLARITE_BADGES[c.statut];
}

export const DECISION_LABELS: Record<DecisionCircuit, string> = {
  FAVORABLE: "Favorable",
  DEFAVORABLE: "Défavorable",
  ACCORDE: "Accordé",
  REFUSE: "Refusé",
  FAIT: "Fait",
};

/** Étapes d'une demande ; l'avis n'y figure que si l'instruction est lisible par le compte. */
export function etapesConge(c: CongeScolariteDetail, instance: InstanceCircuit | null) {
  const avis = instance?.decisions.find((d) => d.etapeCode === ETAPE_AVIS_SCOLARITE);
  return [
    { label: "Brouillon créé", le: c.createdAt },
    ...(c.soumisLe ? [{ label: "Demande soumise", le: c.soumisLe }] : []),
    ...(avis
      ? [
          {
            label: `Avis de la Scolarité : ${DECISION_LABELS[avis.decision].toLowerCase()}`,
            le: avis.createdAt,
            detail: avis.commentaire,
          },
        ]
      : []),
    ...(c.decideLe
      ? [
          {
            label: c.statut === "ACCORDE" ? "Congé accordé" : "Congé refusé",
            le: c.decideLe,
            detail: c.commentaireDecision,
          },
        ]
      : []),
    ...(c.annuleLe ? [{ label: "Demande annulée", le: c.annuleLe, detail: c.motifAnnulation }] : []),
  ];
}
