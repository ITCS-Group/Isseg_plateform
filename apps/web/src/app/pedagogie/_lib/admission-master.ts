import {
  BADGE_A_FAIRE,
  BADGE_DEFAVORABLE,
  BADGE_FAVORABLE,
  BADGE_NEUTRE,
} from "@/components/diplomes/signataire";
import type { ActionCandidature, CandidatureDetail, StatutCandidature } from "@/lib/types/admission-master";

/**
 * Rôle qui ouvre les campagnes, tient les dossiers et décide : valeur par défaut
 * de `ADMISSION_MASTER_ROLES_GESTION` et de `ADMISSION_MASTER_ROLES_DECISION`.
 */
export const ROLES_GESTION_ADMISSION = ["DGA_ETUDES"];

/** Rôles à qui l'API ouvre la lecture (`ADMISSION_MASTER_ROLES_LECTURE`). */
export const ROLES_LECTURE_ADMISSION = [...ROLES_GESTION_ADMISSION, "DIRECTEUR_GENERAL"];

export const API_ADMISSIONS = "/admissions-master";
export const PAGE_ADMISSIONS = "/pedagogie/admissions-master";
export const pageCampagne = (id: string) => `${PAGE_ADMISSIONS}/${id}`;
export const pageCandidature = (id: string) => `${PAGE_ADMISSIONS}/candidatures/${id}`;

/** Miroirs des limites de admission-master.dto.ts (API). */
export const PLACES_MAX = 1000;
export const FRAIS_MAX = 100_000_000;
export const PIECES_MAX = 30;
export const LIBELLE_PIECE_MAX = 200;
export const MOTIF_ADMISSION_MAX = 500;

/** Note de 0 à 10, deux décimales au plus, virgule ou point. */
export const FORME_NOTE = "(?:10(?:[.,]0{1,2})?|[0-9](?:[.,][0-9]{1,2})?)";
export const FORME_NOTE_AIDE = "une note de 0 à 10, par exemple 6,25";
export const lireNote = (saisie: string) => Number(saisie.trim().replace(",", "."));
export const formatNote = (note: number) => note.toLocaleString("fr-FR", { maximumFractionDigits: 2 });

/** États dans l'ordre de la sélection. */
export const STATUTS_CANDIDATURE: readonly StatutCandidature[] = [
  "DEPOSEE",
  "RECEVABLE",
  "ADMISE",
  "LISTE_ATTENTE",
  "NON_ADMISE",
  "IRRECEVABLE",
  "RETIREE",
];

export const STATUT_CANDIDATURE_LABELS: Record<StatutCandidature, string> = {
  DEPOSEE: "Dossier à vérifier",
  RECEVABLE: "Recevable, à décider",
  IRRECEVABLE: "Irrecevable",
  ADMISE: "Admise",
  LISTE_ATTENTE: "Liste d'attente",
  NON_ADMISE: "Non admise",
  RETIREE: "Retirée",
};

const BADGES: Record<StatutCandidature, string> = {
  DEPOSEE: BADGE_A_FAIRE,
  RECEVABLE: BADGE_A_FAIRE,
  IRRECEVABLE: BADGE_DEFAVORABLE,
  ADMISE: BADGE_FAVORABLE,
  LISTE_ATTENTE: BADGE_NEUTRE,
  NON_ADMISE: BADGE_DEFAVORABLE,
  RETIREE: BADGE_NEUTRE,
};

export const badgeCandidature = (statut: StatutCandidature) => ({
  label: STATUT_CANDIDATURE_LABELS[statut],
  className: BADGES[statut],
});

export const ACTION_CANDIDATURE_LABELS: Record<ActionCandidature, string> = {
  DEPOT: "Candidature enregistrée",
  MODIFICATION: "Informations corrigées",
  PIECE_RECUE: "Pièce reçue",
  PIECE_RETIREE: "Réception d'une pièce annulée",
  RECEVABILITE: "Dossier examiné",
  NOTES: "Notes saisies",
  DECISION: "Décision",
  RETRAIT: "Désistement du candidat",
};

/** Miroirs de DEPARTS (API) : états depuis lesquels chaque étape est possible. */
export const peutModifier = (s: StatutCandidature) => s === "DEPOSEE" || s === "IRRECEVABLE";
export const peutNoter = (s: StatutCandidature) => s === "RECEVABLE";
export const peutDecider = (s: StatutCandidature) => s === "RECEVABLE" || s === "LISTE_ATTENTE";
export const peutRetirer = (s: StatutCandidature) =>
  s === "DEPOSEE" || s === "RECEVABLE" || s === "ADMISE" || s === "LISTE_ATTENTE";

/** Ce qui est attendu ensuite ; absent quand la candidature est close. */
export function suiteCandidature(c: CandidatureDetail): string | undefined {
  switch (c.statut) {
    case "DEPOSEE":
      return c.manques.length > 0
        ? "Le dossier est incomplet. Il ne peut pas encore être déclaré recevable."
        : "Le dossier est complet. Il reste à le déclarer recevable.";
    case "IRRECEVABLE":
      return "Le dossier peut encore être complété, puis déclaré recevable.";
    case "RECEVABLE":
      return c.moyenne === null
        ? "Il faut la note de l'écrit et celle de l'oral pour admettre ce candidat."
        : "Les deux notes sont saisies : la décision reste à prendre.";
    case "LISTE_ATTENTE":
      return "Ce candidat a la moyenne exigée. Il peut être admis si une place se libère.";
    default:
      return undefined;
  }
}

/** Dernier jour de dépôt passé, à la date de Conakry (UTC). */
export const depotsClos = (dateLimite: string) => new Date().toISOString().slice(0, 10) > dateLimite;
