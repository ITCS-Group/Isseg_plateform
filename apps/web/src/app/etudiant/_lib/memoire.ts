import type {
  ActionMemoire,
  EtapeMemoire,
  Memoire,
  MemoireDetail,
  QualiteJury,
  StatutMemoire,
} from "@/lib/types/memoires";

const ATTENTE = "bg-status-orange/10 text-status-orange";
const FAVORABLE = "bg-status-green/10 text-status-green";
const DEFAVORABLE = "bg-status-red/10 text-status-red";
const NEUTRE = "bg-status-neutral/10 text-status-neutral";

/** Miroir des limites de SujetDto et AbandonnerMemoireDto (API). */
export const SUJET_MIN = 10;
export const SUJET_MAX = 400;
export const PROBLEMATIQUE_MAX = 5000;
export const ENCADRANT_SOUHAITE_MAX = 150;
export const MOTIF_RETRAIT_MAX = 1000;

/** États où le mémoire est en cours : l'étudiant ne peut pas en proposer un autre. */
const EN_COURS: readonly StatutMemoire[] = ["PROPOSE", "VALIDE", "DEPOSE", "AUTORISE", "PROGRAMME"];

export const estEnCours = (m: Pick<Memoire, "statut">): boolean => EN_COURS.includes(m.statut);

/** Miroir de ETATS_DEPART.deposer : remplaçable tant que l'encadrant ne s'est pas prononcé. */
export const peutDeposer = (m: Pick<Memoire, "statut">): boolean => m.statut === "VALIDE" || m.statut === "DEPOSE";

/** État du mémoire, dit du point de vue de l'étudiant. */
export function badgeMemoire(m: Pick<Memoire, "statut" | "tour">): { label: string; className: string } {
  switch (m.statut) {
    case "PROPOSE":
      return { label: "Sujet en cours d'examen", className: ATTENTE };
    case "VALIDE":
      return { label: m.tour > 1 ? "Manuscrit à reprendre" : "Manuscrit à déposer", className: ATTENTE };
    case "DEPOSE":
      return { label: "En lecture par l'encadrant", className: ATTENTE };
    case "AUTORISE":
      return { label: "Soutenance autorisée", className: FAVORABLE };
    case "PROGRAMME":
      return { label: "Soutenance programmée", className: FAVORABLE };
    case "SOUTENU":
      return { label: "Soutenu, admis", className: FAVORABLE };
    case "REFUSE":
      return { label: "Sujet refusé", className: DEFAVORABLE };
    default:
      return { label: "Abandonné", className: NEUTRE };
  }
}

/** Ce qui est attendu, et de qui. */
export function prochaineEtape(m: Pick<Memoire, "statut" | "tour">): string {
  switch (m.statut) {
    case "PROPOSE":
      return "Votre sujet est examiné. S'il est validé, un encadrant est désigné. D'ici là, vous pouvez le corriger ou le retirer.";
    case "VALIDE":
      return m.tour > 1
        ? "Reprenez votre manuscrit en suivant les remarques, puis déposez la nouvelle version."
        : "Rédigez votre mémoire avec votre encadrant, puis déposez le manuscrit.";
    case "DEPOSE":
      return "Votre encadrant lit le manuscrit : il autorise la soutenance ou demande des corrections. Vous pouvez encore remplacer le fichier.";
    case "AUTORISE":
      return "Votre encadrant a autorisé la soutenance. La date, le lieu et le jury restent à fixer.";
    case "PROGRAMME":
      return "Présentez-vous à la date et au lieu indiqués. Le résultat s'affichera ici.";
    case "SOUTENU":
      return "Votre mémoire est soutenu et admis.";
    case "REFUSE":
      return "Ce sujet n'est pas retenu. Vous pouvez en proposer un autre.";
    default:
      return "Ce mémoire est abandonné. Vous pouvez proposer un autre sujet.";
  }
}

export const ACTION_MEMOIRE_LABELS: Record<ActionMemoire, string> = {
  PROPOSITION: "Sujet proposé",
  MODIFICATION: "Sujet modifié",
  VALIDATION_SUJET: "Sujet validé, encadrant désigné",
  REFUS_SUJET: "Sujet refusé",
  CHANGEMENT_ENCADREMENT: "Encadrement modifié",
  DEPOT: "Manuscrit déposé",
  AVIS_FAVORABLE: "Soutenance autorisée par l'encadrant",
  CORRECTIONS_DEMANDEES: "Corrections demandées par l'encadrant",
  PROGRAMMATION: "Soutenance programmée",
  ADMISSION: "Mémoire soutenu : admis",
  AJOURNEMENT: "Mémoire ajourné par le jury",
  ABANDON: "Mémoire abandonné",
};

export const QUALITE_JURY_LABELS: Record<QualiteJury, string> = {
  PRESIDENT: "Président",
  RAPPORTEUR: "Rapporteur",
  EXAMINATEUR: "Examinateur",
  ENCADRANT: "Encadrant",
};

const DECISIONS_MOTIVEES: Partial<Record<StatutMemoire, readonly ActionMemoire[]>> = {
  VALIDE: ["CORRECTIONS_DEMANDEES", "AJOURNEMENT"],
  REFUSE: ["REFUS_SUJET"],
  ABANDONNE: ["ABANDON"],
};

/** Dernière décision motivée qui explique l'état actuel : corrections, ajournement, refus, abandon. */
export function decisionMotivee(m: Pick<MemoireDetail, "statut" | "historique">): EtapeMemoire | null {
  const actions = DECISIONS_MOTIVEES[m.statut] ?? [];
  return [...m.historique].reverse().find((e) => e.motif && actions.includes(e.action)) ?? null;
}

/** Taille d'un fichier, en Ko ou Mo. */
export function formatTaille(octets: number): string {
  const mo = octets / 1_048_576;
  return mo >= 1
    ? `${mo.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} Mo`
    : `${Math.max(1, Math.round(octets / 1024))} Ko`;
}
