import { ClipboardList, Wrench } from "lucide-react";
import type { Compteur } from "@/components/GroupeCompteurs";
import {
  BADGE_A_FAIRE,
  BADGE_DEFAVORABLE,
  BADGE_FAVORABLE,
  BADGE_NEUTRE,
} from "@/components/diplomes/signataire";
import type { StatutReclamation } from "@/lib/types/notes-etudiant";

/** Rôle qui décide au nom de la section, valeur par défaut de `CIRCUIT_NOTES_ROLES_SECTION`. */
export const ROLES_DECISION_RECLAMATIONS = ["CHEF_SECTION"];

/** La DGA Études voit toutes les réclamations, sans décider. L'API n'en ouvre aucune à ADMIN. */
export const ROLES_RECLAMATIONS = [...ROLES_DECISION_RECLAMATIONS, "DGA_ETUDES"];

export const PAGE_RECLAMATIONS = "/pedagogie/reclamations-notes";

export const STATUTS_RECLAMATION: readonly StatutReclamation[] = ["DEPOSEE", "FONDEE", "CORRIGEE", "NON_FONDEE"];

export const STATUT_RECLAMATION_LABELS: Record<StatutReclamation, string> = {
  DEPOSEE: "À examiner",
  FONDEE: "Fondée, à corriger",
  CORRIGEE: "Notes corrigées",
  NON_FONDEE: "Non fondée",
};

export function badgeReclamation(statut: StatutReclamation, decide: boolean) {
  const className = {
    DEPOSEE: decide ? BADGE_A_FAIRE : BADGE_NEUTRE,
    FONDEE: BADGE_A_FAIRE,
    CORRIGEE: BADGE_FAVORABLE,
    NON_FONDEE: BADGE_DEFAVORABLE,
  }[statut];
  return { label: STATUT_RECLAMATION_LABELS[statut], className };
}

/** Étapes de l'historique, lues par la section et la DGA Études. */
export const ETAPE_RECLAMATION_LABELS: Record<StatutReclamation, string> = {
  DEPOSEE: "Réclamation déposée par l'étudiant",
  FONDEE: "Section : réclamation fondée",
  NON_FONDEE: "Section : réclamation non fondée",
  CORRIGEE: "Notes corrigées",
};

export const COMPTEURS_RECLAMATIONS: Compteur[] = [
  { statut: "DEPOSEE", label: "À examiner", icon: ClipboardList, lien: "Voir celles à examiner" },
  { statut: "FONDEE", label: "Fondées, à corriger", icon: Wrench, lien: "Voir celles à corriger" },
];
