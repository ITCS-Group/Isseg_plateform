import { ClipboardCheck, FileEdit } from "lucide-react";
import {
  BADGE_A_FAIRE,
  BADGE_DEFAVORABLE,
  BADGE_FAVORABLE,
  BADGE_NEUTRE,
} from "@/components/diplomes/signataire";
import type { Compteur } from "@/components/GroupeCompteurs";
import type { StatutCours } from "@/lib/types/cours";

/** Adresses envoyées par l'API dans ses notifications. */
export const PAGE_COURS = "/pedagogie/cours";
export const PAGE_MES_COURS = "/enseignant/mes-cours";
export const PAGE_COURS_ADMIN = "/admin/referentiels/cours";

/** Rôles de l'espace Pédagogie qui lisent et créent des cours. */
export const ROLES_COURS = ["DGA_ETUDES", "CHEF_DEPARTEMENT"];
/** Seul rôle qui valide un cours. */
export const ROLE_VALIDATION_COURS = "DGA_ETUDES";
/** Rôles qui donnent un cours approuvé à une classe (POST /cours-classes). */
export const ROLES_RATTACHEMENT = ["DGA_ETUDES", "ADMIN"];

/** Miroirs des bornes de CreerCoursDto et DeciderCoursDto. */
export const CODE_MAX = 30;
export const TITRE_MAX = 200;
export const TEXTE_MAX = 5000;
export const MOTIF_COURS_MAX = 2000;

export const STATUTS_COURS: readonly StatutCours[] = ["EN_ATTENTE", "A_REVISER", "APPROUVE", "REJETE"];

export const STATUT_COURS_LABELS: Record<StatutCours, string> = {
  EN_ATTENTE: "En attente de validation",
  A_REVISER: "À réviser",
  APPROUVE: "Approuvé",
  REJETE: "Rejeté",
};

/** En orange, ce qui attend le lecteur : la validation pour la DGA Études, la révision pour les autres. */
export function badgeCours(statut: StatutCours, valide: boolean) {
  const attendu: StatutCours = valide ? "EN_ATTENTE" : "A_REVISER";
  const className =
    statut === attendu
      ? BADGE_A_FAIRE
      : statut === "APPROUVE"
        ? BADGE_FAVORABLE
        : statut === "REJETE"
          ? BADGE_DEFAVORABLE
          : BADGE_NEUTRE;
  return { label: STATUT_COURS_LABELS[statut], className };
}

export const SUITE_COURS: Record<StatutCours, string> = {
  EN_ATTENTE: "La DGA Études doit valider ce cours avant qu'il soit donné à une classe.",
  A_REVISER: "Le cours doit être corrigé, puis il repartira en validation.",
  APPROUVE: "Le cours ne se modifie plus : son code et son intitulé figurent sur les notes et les relevés.",
  REJETE: "Ce refus est définitif : le cours ne sera donné à aucune classe.",
};

export const COMPTEURS_COURS: Compteur[] = [
  { statut: "EN_ATTENTE", label: "En attente de validation", icon: ClipboardCheck, lien: "Voir les cours" },
  { statut: "A_REVISER", label: "À réviser", icon: FileEdit, lien: "Voir les cours à réviser" },
];
