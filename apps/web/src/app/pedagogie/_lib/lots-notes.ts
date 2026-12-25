import { ClipboardCheck, FileCheck2 } from "lucide-react";
import type { Compteur } from "@/components/GroupeCompteurs";
import {
  BADGE_A_FAIRE,
  BADGE_FAVORABLE,
  BADGE_NEUTRE,
} from "@/components/diplomes/signataire";
import type { DecisionNotes, EtapeCircuitNotes, LotNotes } from "@/lib/types/lots-notes";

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

/** Rôles du circuit à qui l'API ouvre les notes avant leur publication. */
const ROLES_LECTURE_NOTES = ["CHEF_SECTION", "CHEF_DEPARTEMENT", "DGA_ETUDES"];

export const litNotesAvantPublication = (roles: readonly string[]) =>
  ROLES_LECTURE_NOTES.some((r) => roles.includes(r));

/** Vrai si l'un des rôles valide à cette étape ; l'API vérifie aussi le périmètre et le titulaire. */
export function valide(roles: readonly string[], etape: EtapeCircuitNotes): boolean {
  const validateur = VALIDATEURS[etape];
  return !!validateur && roles.includes(validateur.role);
}

/** Qui doit agir sur le lot, ou `null` s'il est publié. */
export function attenduDe(etape: EtapeCircuitNotes): string | null {
  return etape === "PUBLIE" ? null : (VALIDATEURS[etape]?.label ?? "l'enseignant du cours");
}

export const etapeVoisine = (etape: EtapeCircuitNotes, ecart: 1 | -1) =>
  ETAPES_NOTES[ETAPES_NOTES.indexOf(etape) + ecart];

export function badgeLot(lot: Pick<LotNotes, "etapeCourante">, roles: readonly string[]) {
  const etape = lot.etapeCourante;
  const className =
    etape === "PUBLIE" ? BADGE_FAVORABLE : valide(roles, etape) ? BADGE_A_FAIRE : BADGE_NEUTRE;
  return { label: ETAPE_NOTES_LABELS[etape], className };
}

const DECISION_NOTES_LABELS: Record<DecisionNotes, string> = {
  APPROUVE: "approuvé",
  RENVOYE: "renvoyé à l'étape précédente",
  REJETE: "rejeté, retour à la saisie",
};

export function libelleDecision(etape: EtapeCircuitNotes, decision: DecisionNotes): string {
  if (decision === "APPROUVE" && etape === "SAISIE_ENSEIGNANT") return "Notes soumises par l'enseignant";
  if (decision === "APPROUVE" && etape === "PRESENTATION_ETUDIANTS") return "Notes transmises à la section";
  return `${ETAPE_NOTES_LABELS[etape]} : ${DECISION_NOTES_LABELS[decision]}`;
}

export const PAGE_LOTS = "/pedagogie/lots-notes";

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
