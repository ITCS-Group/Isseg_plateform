import { BookOpenCheck, CalendarClock } from "lucide-react";
import type { Compteur } from "@/components/GroupeCompteurs";
import {
  BADGE_A_FAIRE,
  BADGE_DEFAVORABLE,
  BADGE_FAVORABLE,
  BADGE_NEUTRE,
} from "@/components/diplomes/signataire";
import type { Memoire, StatutMemoire } from "@/lib/types/memoires";

/**
 * Rôle qui décide des sujets et suit les mémoires, valeur par défaut de
 * `MEMOIRES_ROLES_DECISION_SUJET` et de `MEMOIRES_ROLES_GESTION`.
 */
export const ROLES_GESTION_MEMOIRES = ["DGA_ETUDES"];

/** Rôles à qui l'API ouvre la liste ; chef et secrétaire n'y lisent que leur périmètre. */
export const ROLES_LECTURE_MEMOIRES = [
  ...ROLES_GESTION_MEMOIRES,
  "DIRECTEUR_GENERAL",
  "CHEF_DEPARTEMENT",
  "CHEF_SECTION",
  "SECRETAIRE_DEPARTEMENT",
];

export const PAGE_MEMOIRES = "/pedagogie/memoires";
export const PAGE_MEMOIRES_ENSEIGNANT = "/enseignant/memoires";

/** Miroirs des limites de DeciderSujetDto et ChangerEncadrementDto (API). */
export const CO_ENCADRANT_MAX = 200;
export const MOTIF_MEMOIRE_MAX = 1000;
/** Miroir de la limite d'AvisEncadrantDto (API). */
export const CORRECTIONS_MAX = 2000;
/** Miroirs des limites de ProgrammerSoutenanceDto, et valeur par défaut de `MEMOIRES_JURY_MINIMUM` (API). */
export const LIEU_MAX = 200;
export const MEMBRE_EXTERIEUR_MAX = 200;
export const JURY_MIN = 3;
export const JURY_MAX = 10;
/** Miroir de la limite de SaisirResultatDto (API). */
export const MOTIF_RESULTAT_MAX = 2000;

/** États dans l'ordre du circuit. */
export const STATUTS_MEMOIRE: readonly StatutMemoire[] = [
  "PROPOSE",
  "VALIDE",
  "DEPOSE",
  "AUTORISE",
  "PROGRAMME",
  "SOUTENU",
  "REFUSE",
  "ABANDONNE",
];

export const STATUT_MEMOIRE_LABELS: Record<StatutMemoire, string> = {
  PROPOSE: "Sujet à examiner",
  VALIDE: "Manuscrit attendu",
  DEPOSE: "En lecture par l'encadrant",
  AUTORISE: "Soutenance à fixer",
  PROGRAMME: "Soutenance programmée",
  SOUTENU: "Soutenu, admis",
  REFUSE: "Sujet refusé",
  ABANDONNE: "Abandonné",
};

/** États qui attendent la gestion des mémoires, et non l'étudiant ou l'encadrant. */
const ATTEND_LA_GESTION: readonly StatutMemoire[] = ["PROPOSE", "AUTORISE"];

/** `actionAttendue` : le compte a lui-même un avis à rendre ou un résultat à enregistrer. */
export function badgeSuivi(statut: StatutMemoire, gestion: boolean, actionAttendue = false) {
  const className =
    actionAttendue || (gestion && ATTEND_LA_GESTION.includes(statut))
      ? BADGE_A_FAIRE
      : statut === "SOUTENU"
        ? BADGE_FAVORABLE
        : statut === "REFUSE"
          ? BADGE_DEFAVORABLE
          : BADGE_NEUTRE;
  return { label: STATUT_MEMOIRE_LABELS[statut], className };
}

/** Ce qui est attendu, et de qui ; absent quand le mémoire est clos. */
export const SUITE_MEMOIRE: Partial<Record<StatutMemoire, string>> = {
  PROPOSE: "Le sujet attend la décision de la DGA Études, qui désigne l'encadrant.",
  VALIDE: "L'étudiant prépare son manuscrit avec son encadrant, puis le dépose.",
  DEPOSE: "L'encadrant lit le manuscrit : il autorise la soutenance ou demande des corrections.",
  AUTORISE: "L'encadrant a autorisé la soutenance. La date, le lieu et le jury restent à fixer.",
  PROGRAMME: "Le résultat du jury sera enregistré après la soutenance, avec le procès-verbal.",
};

/** Avant la validation, l'étudiant corrige lui-même sa proposition ; après le dépôt, l'API refuse. */
export const peutReformuler = (statut: StatutMemoire) => statut === "VALIDE";

/** Miroir de ETATS_DEPART (API). Après l'autorisation, l'encadrant qui l'a donnée reste celui du mémoire. */
export const peutChangerEncadrement = (statut: StatutMemoire) => statut === "VALIDE" || statut === "DEPOSE";

/** Miroir de ETATS_DEPART (API) : une soutenance fixée se refixe jusqu'au résultat. */
export const peutFixerSoutenance = (statut: StatutMemoire) => statut === "AUTORISE" || statut === "PROGRAMME";

/** L'API refuse un résultat avant l'heure de la soutenance. */
export const peutSaisirResultat = (m: Pick<Memoire, "statut" | "dateSoutenance">) =>
  m.statut === "PROGRAMME" && !!m.dateSoutenance && new Date(m.dateSoutenance) <= new Date();

export const COMPTEURS_MEMOIRES: Compteur[] = [
  { statut: "PROPOSE", label: "Sujets à examiner", icon: BookOpenCheck, lien: "Voir les sujets" },
  { statut: "AUTORISE", label: "Soutenances à fixer", icon: CalendarClock, lien: "Voir les mémoires" },
];
