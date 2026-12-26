import { ClipboardCheck, FileCheck2 } from "lucide-react";
import type { Compteur } from "@/components/GroupeCompteurs";
import {
  BADGE_A_FAIRE,
  BADGE_FAVORABLE,
  BADGE_NEUTRE,
} from "@/components/diplomes/signataire";
import type { DecisionNotes, EtapeCircuitNotes } from "@/lib/types/lots-notes";

/** Étapes dans l'ordre du circuit (apps/api/src/pedagogie/lot-notes/circuit-notes.ts). */
export const ETAPES_NOTES: readonly EtapeCircuitNotes[] = [
  "SAISIE_ENSEIGNANT",
  "PRESENTATION_ETUDIANTS",
  "SECTION",
  "COMITE_PROGRAMME",
  "CONSEIL_DEPARTEMENT",
  "COMMISSION_PEDAGOGIQUE",
  "GRAND_CONSEIL",
  "PUBLIE",
];

export const ETAPE_NOTES_LABELS: Record<EtapeCircuitNotes, string> = {
  SAISIE_ENSEIGNANT: "Saisie par l'enseignant",
  PRESENTATION_ETUDIANTS: "Présentation aux étudiants",
  SECTION: "Section",
  COMITE_PROGRAMME: "Comité de programme",
  CONSEIL_DEPARTEMENT: "Conseil de département",
  COMMISSION_PEDAGOGIQUE: "Commission pédagogique",
  GRAND_CONSEIL: "Grand Conseil",
  PUBLIE: "Publié",
};

/**
 * Rôle qui valide à chaque étape, valeur par défaut de `CIRCUIT_NOTES_ROLES_*`.
 * Les deux premières étapes reviennent à l'enseignant titulaire du cours.
 */
const VALIDATEURS: Partial<Record<EtapeCircuitNotes, { role: string; label: string }>> = {
  SECTION: { role: "CHEF_SECTION", label: "le chef de section" },
  COMITE_PROGRAMME: { role: "CHEF_SECTION", label: "le chef de section" },
  CONSEIL_DEPARTEMENT: { role: "CHEF_DEPARTEMENT", label: "le chef de département" },
  COMMISSION_PEDAGOGIQUE: { role: "DGA_ETUDES", label: "la DGA Études" },
  GRAND_CONSEIL: { role: "DIRECTEUR_GENERAL", label: "le directeur général" },
};

/** Rôles qui décident à une étape du circuit, hors enseignant. */
export const ROLES_VALIDATION_NOTES = ["CHEF_SECTION", "CHEF_DEPARTEMENT", "DGA_ETUDES", "DIRECTEUR_GENERAL"];

/** Rôles du circuit à qui l'API ouvre les notes avant leur publication. */
const ROLES_LECTURE_NOTES = ["CHEF_SECTION", "CHEF_DEPARTEMENT", "DGA_ETUDES"];

export const litNotesAvantPublication = (roles: readonly string[]) =>
  ROLES_LECTURE_NOTES.some((r) => roles.includes(r));

/** Étapes où l'enseignant titulaire du cours agit. */
export const etapeDuTitulaire = (etape: EtapeCircuitNotes) =>
  etape === "SAISIE_ENSEIGNANT" || etape === "PRESENTATION_ETUDIANTS";

/**
 * Vrai si le compte peut agir à cette étape : par l'un de ses rôles, ou comme
 * titulaire dans l'espace enseignant. L'API vérifie aussi le périmètre et le titulaire.
 */
export function aFaire(etape: EtapeCircuitNotes, roles: readonly string[], enseignant = false): boolean {
  if (etapeDuTitulaire(etape)) return enseignant;
  const validateur = VALIDATEURS[etape];
  return !!validateur && roles.includes(validateur.role);
}

/** Qui doit agir sur le lot, ou `null` s'il est publié. */
export function attenduDe(etape: EtapeCircuitNotes): string | null {
  return etape === "PUBLIE" ? null : (VALIDATEURS[etape]?.label ?? "l'enseignant du cours");
}

export function badgeLot(etape: EtapeCircuitNotes, attendu: boolean) {
  const className = etape === "PUBLIE" ? BADGE_FAVORABLE : attendu ? BADGE_A_FAIRE : BADGE_NEUTRE;
  return { label: ETAPE_NOTES_LABELS[etape], className };
}

interface ActionLot {
  decision: DecisionNotes;
  bouton: string;
  /** Libellé du motif demandé ; vide pour une approbation. */
  motif: string;
  /** Conséquence de l'action, lue avant de confirmer. */
  explication: string;
  confirmer: string;
  succes: string;
}

/** Décisions proposées à l'étape en cours, et ce que chacune entraîne. */
export function textesDecision(etape: EtapeCircuitNotes): { titre: string; intro: string; actions: ActionLot[] } {
  if (etape === "SAISIE_ENSEIGNANT") {
    return {
      titre: "Soumettre les notes",
      intro:
        "Relisez les notes ci-dessus. Un étudiant qui n'y figure pas n'a aucune note : il ne sera pas consulté.",
      actions: [
        {
          decision: "APPROUVE",
          bouton: "Présenter aux étudiants",
          motif: "",
          explication:
            "Chaque étudiant noté sera prévenu et pourra valider ou contester ses notes. Vous ne pourrez plus les modifier sans reprendre la saisie.",
          confirmer: "Confirmer la présentation",
          succes: "Notes présentées aux étudiants.",
        },
      ],
    };
  }
  if (etape === "PRESENTATION_ETUDIANTS") {
    return {
      titre: "Suite à donner",
      intro:
        "La transmission est possible quand chaque contestation a reçu votre réponse, et que tous les étudiants ont répondu ou que le délai est passé. Pour changer une note, reprenez la saisie.",
      actions: [
        {
          decision: "APPROUVE",
          bouton: "Transmettre à la section",
          motif: "",
          explication: "La présentation sera close et le chef de section prévenu.",
          confirmer: "Confirmer la transmission",
          succes: "Notes transmises à la section.",
        },
        {
          decision: "RENVOYE",
          bouton: "Reprendre la saisie",
          motif: "Motif de la reprise",
          explication:
            "La présentation sera interrompue. Après correction, les notes seront présentées de nouveau à tous les étudiants.",
          confirmer: "Confirmer la reprise",
          succes: "Saisie reprise. Vous pouvez modifier les notes.",
        },
      ],
    };
  }

  const rang = ETAPES_NOTES.indexOf(etape);
  const suivante = ETAPE_NOTES_LABELS[ETAPES_NOTES[rang + 1]];
  const precedente = ETAPE_NOTES_LABELS[ETAPES_NOTES[rang - 1]];
  const publication = etape === "GRAND_CONSEIL";
  return {
    titre: "Votre décision",
    intro: `Étape : ${ETAPE_NOTES_LABELS[etape]}. Vous validez toutes les notes du cours ensemble.`,
    actions: [
      {
        decision: "APPROUVE",
        bouton: publication ? "Approuver et publier" : "Approuver",
        motif: "",
        explication: publication
          ? "Les notes seront publiées et chaque étudiant sera prévenu. Elles ne changeront plus que par une correction formelle."
          : `Les notes passeront à l'étape suivante : ${suivante}.`,
        confirmer: publication ? "Confirmer la publication" : "Confirmer l'approbation",
        succes: publication
          ? "Notes publiées. Les étudiants sont prévenus."
          : `Notes approuvées. Étape suivante : ${suivante}.`,
      },
      {
        decision: "RENVOYE",
        bouton: "Renvoyer à l'étape précédente",
        motif: "Motif du renvoi",
        explication: `Les notes reviendront à l'étape précédente : ${precedente}.`,
        confirmer: "Confirmer le renvoi",
        succes: `Notes renvoyées. Étape en cours : ${precedente}.`,
      },
      {
        decision: "REJETE",
        bouton: "Rejeter",
        motif: "Motif du rejet",
        explication:
          "Les notes reviendront à l'enseignant, qui pourra les modifier. Tout le circuit recommencera, présentation aux étudiants comprise.",
        confirmer: "Confirmer le rejet",
        succes: "Notes rejetées. L'enseignant est prévenu et peut les corriger.",
      },
    ],
  };
}

const DECISION_NOTES_LABELS: Record<DecisionNotes, string> = {
  APPROUVE: "approuvé",
  RENVOYE: "renvoyé à l'étape précédente",
  REJETE: "rejeté, retour à la saisie",
};

export function libelleDecision(etape: EtapeCircuitNotes, decision: DecisionNotes): string {
  if (decision === "APPROUVE" && etape === "SAISIE_ENSEIGNANT") return "Notes soumises par l'enseignant";
  if (decision === "APPROUVE" && etape === "PRESENTATION_ETUDIANTS") return "Notes transmises à la section";
  if (etape === "PRESENTATION_ETUDIANTS") return "Saisie reprise par l'enseignant";
  return `${ETAPE_NOTES_LABELS[etape]} : ${DECISION_NOTES_LABELS[decision]}`;
}

export const PAGE_LOTS = "/pedagogie/lots-notes";
export const PAGE_LOTS_ENSEIGNANT = "/enseignant/lots-notes";

/** Vue par défaut de la liste : GET /lots-notes/a-decider. */
export const VUE_LOTS_A_DECIDER = "A_DECIDER";

/** Compteurs des tableaux de bord ; `/lots-notes` se filtre par `etape`, d'où la source. */
export const COMPTEURS_LOTS: Compteur[] = [
  {
    statut: VUE_LOTS_A_DECIDER,
    label: "À décider",
    icon: ClipboardCheck,
    lien: "Voir les notes à valider",
    source: { api: "/lots-notes/a-decider", params: {} },
  },
  {
    statut: "PUBLIE",
    label: "Publiés",
    icon: FileCheck2,
    lien: "Voir les notes publiées",
    source: { api: "/lots-notes", params: { etape: "PUBLIE" } },
  },
];
