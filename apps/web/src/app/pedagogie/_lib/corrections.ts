import { FileEdit } from "lucide-react";
import type { Compteur } from "@/components/GroupeCompteurs";
import { BADGE_A_FAIRE, BADGE_DEFAVORABLE, BADGE_FAVORABLE, BADGE_NEUTRE } from "@/components/diplomes/signataire";
import type { StatutCorrection } from "@/lib/types/corrections-notes";
import { ROLES_ESPACE_ENSEIGNANT } from "../../enseignant/_lib/saisie";
import { ROLES_ESPACE_PEDAGOGIE } from "./diplomes";
import { PAGE_LOTS, PAGE_LOTS_ENSEIGNANT } from "./lots-notes";

/**
 * Rôle qui demande une correction depuis l'espace Pédagogie ; le titulaire du
 * cours la demande depuis le sien. Défaut de `CORRECTION_NOTES_ROLES_DEMANDE`.
 */
export const ROLES_DEMANDE_CORRECTION = ["CHEF_SECTION"];

/** Rôle qui décide, valeur par défaut de `CORRECTION_NOTES_ROLES_DECISION`. */
export const ROLES_DECISION_CORRECTION = ["DIRECTEUR_GENERAL"];

export const PAGE_CORRECTIONS = "/pedagogie/corrections-notes";
const PAGE_CORRECTIONS_ENSEIGNANT = "/enseignant/corrections-notes";

/** Miroirs de MOTIF_CORRECTION_MAX et de LIGNES_CORRECTION_MAX (API). */
export const MOTIF_CORRECTION_MAX = 2000;
export const LIGNES_CORRECTION_MAX = 200;

export const lienCorrection = (id: string, enseignant: boolean) =>
  `${enseignant ? PAGE_CORRECTIONS_ENSEIGNANT : PAGE_CORRECTIONS}/${id}`;

export const lienDemandeCorrection = (lotId: string, enseignant: boolean, reclamationId?: string) =>
  `${enseignant ? PAGE_LOTS_ENSEIGNANT : PAGE_LOTS}/${lotId}/correction${
    reclamationId ? `?reclamation=${reclamationId}` : ""
  }`;

const STATUT_CORRECTION_LABELS: Record<StatutCorrection, string> = {
  EN_ATTENTE: "En attente de décision",
  APPROUVEE: "Approuvée",
  REFUSEE: "Refusée",
};

export function badgeCorrection(statut: StatutCorrection, aDecider = false) {
  const className = {
    EN_ATTENTE: aDecider ? BADGE_A_FAIRE : BADGE_NEUTRE,
    APPROUVEE: BADGE_FAVORABLE,
    REFUSEE: BADGE_DEFAVORABLE,
  }[statut];
  return { label: aDecider ? "À décider" : STATUT_CORRECTION_LABELS[statut], className };
}

export const COMPTEURS_CORRECTIONS: Compteur[] = [
  {
    statut: "EN_ATTENTE",
    label: "À décider",
    icon: FileEdit,
    lien: "Voir les corrections",
    source: { api: "/corrections-notes/a-decider", params: {} },
  },
];

/**
 * Où ce compte lit la correction de l'adresse, ou `null` s'il est au bon
 * endroit. Les notifications mènent toutes à `/pedagogie/corrections-notes/:id`,
 * y compris celles de l'enseignant qui a fait la demande.
 */
export function adresseDeLaCorrection(pathname: string, roles: readonly string[]): string | null {
  const id = pathname.match(new RegExp(`^${PAGE_CORRECTIONS}/([^/]+)/?$`))?.[1];
  const a = (admis: readonly string[]) => admis.some((r) => roles.includes(r));
  return id && !a(ROLES_ESPACE_PEDAGOGIE) && a(ROLES_ESPACE_ENSEIGNANT) ? lienCorrection(id, true) : null;
}
