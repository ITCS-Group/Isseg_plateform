import type {
  Authentification,
  AuthentificationDetail,
  ChampCompare,
  ResultatAuthentification,
  StatutAuthentification,
} from "@/lib/types/authentifications";

export const PAGE_AUTHENTIFICATIONS_SCOLARITE = "/scolarite/authentifications";
export const PAGE_AUTHENTIFICATIONS_DIRECTION = "/direction/authentifications";

/** Valeur par défaut de `AUTHENTIFICATION_DIPLOMES_ROLES_INSTRUCTION` (API). */
export const ROLES_AUTHENTIFICATION = ["SCOLARITE"];

/** Miroirs des limites de ConclureAuthentificationDto et ClasserAuthentificationDto. */
export const MOTIF_MIN = 3;
export const MOTIF_MAX = 2000;
export const REFERENCE_ARCHIVE_MAX = 200;

const ATTENTE = "bg-status-orange/10 text-status-orange";
const NEUTRE = "bg-status-neutral/10 text-status-neutral";
const DEFAVORABLE = "bg-status-red/10 text-status-red";

export const STATUTS: Record<StatutAuthentification, string> = {
  DEPOSEE: "À instruire",
  CONCLUE: "Conclue",
  SANS_SUITE: "Sans suite",
};

/** Les quatre résultats de l'ISSEG ; leur définition précise reste à confirmer avec la Scolarité. */
export const RESULTATS: Record<ResultatAuthentification, { label: string; className: string }> = {
  AUTHENTIQUE: { label: "Authentique", className: "bg-status-green/10 text-status-green" },
  FAUX: { label: "Faux", className: DEFAVORABLE },
  FALSIFIE: { label: "Falsifié", className: DEFAVORABLE },
  DENATURE: { label: "Dénaturé", className: DEFAVORABLE },
};

export const CODES_RESULTAT = Object.keys(RESULTATS) as ResultatAuthentification[];
export const CODES_STATUT = Object.keys(STATUTS) as StatutAuthentification[];

export function badgeAuthentification(a: Pick<Authentification, "statut" | "resultat">) {
  if (a.resultat) return RESULTATS[a.resultat];
  return { label: STATUTS[a.statut], className: a.statut === "DEPOSEE" ? ATTENTE : NEUTRE };
}

export const CHAMPS: Record<ChampCompare, string> = {
  numero: "Numéro",
  nom: "Nom",
  prenom: "Prénom",
  dateNaissance: "Date de naissance",
  intitule: "Intitulé",
  mention: "Mention",
  anneeUniversitaire: "Année universitaire",
};

/** Date de naissance `AAAA-MM-JJ` au format français ; les autres valeurs restent telles quelles. */
export const valeurLue = (v: string | null) =>
  v ? v.replace(/^(\d{4})-(\d{2})-(\d{2})$/, "$3/$2/$1") : "Non indiqué";

const ACTIONS: Record<AuthentificationDetail["journal"][number]["action"], string> = {
  DEPOT: "Demande enregistrée",
  SCAN: "Scan du diplôme joint",
  CONCLUSION: "Conclusion rendue",
  CLASSEMENT: "Demande classée sans suite",
};

export const etapes = (a: AuthentificationDetail) =>
  a.journal.map((j) => ({ label: ACTIONS[j.action], le: j.createdAt, detail: j.motif }));
