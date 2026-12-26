import type {
  PublicationDetail,
  NoticePublication,
  SensAvis,
  StatutPublication,
  TypePiecePublication,
  TypePublication,
} from "@/lib/types/publications";

export const API_PUBLICATIONS = "/publications";
export const PAGE_PUBLICATIONS = "/publications";

/** Limites des DTO de l'API. */
export const TITRE_MAX = 300;
export const RESUME_MAX = 5000;
export const AUTEURS_MAX = 30;
export const NOM_MAX = 150;
export const NUMERO_REVUE_MAX = 50;
export const AVIS_MAX = 5000;
export const MOTIF_DECISION_MAX = 2000;
export const MOTIF_RETRAIT_MAX = 1000;
export const MOTIF_ISBN_MAX = 500;
export const EXEMPLAIRES_MAX = 1000;
export const CODE_ARCHIVE_PATTERN = "[A-Za-z0-9][A-Za-z0-9 ._\\/\\-]*";

// Valeurs par défaut de EDITIONS_* (apps/api/src/editions/editions.config.ts).
const ROLES_GESTION: readonly string[] = ["RESPONSABLE_PUBLICATIONS"];
const ROLES_DECISION: readonly string[] = ["DGA_RECHERCHE"];
export const ROLES_ESPACE_PUBLICATIONS: readonly string[] = [
  ...ROLES_GESTION,
  ...ROLES_DECISION,
  "DIRECTEUR_INNOVATION",
  "DIRECTEUR_GENERAL",
];
export const gerePublications = (roles: readonly string[]) => ROLES_GESTION.some((r) => roles.includes(r));
/** Enregistre la décision du comité de lecture. */
export const decidePublications = (roles: readonly string[]) => ROLES_DECISION.some((r) => roles.includes(r));
export const REVUES = ["Pesso", "Faisceau"];
const TYPES_ISBN_OBLIGATOIRE: readonly TypePublication[] = ["OUVRAGE"];
export const isbnObligatoire = (type: TypePublication) => TYPES_ISBN_OBLIGATOIRE.includes(type);

// ── Libellés ───────────────────────────────────────────────────────────────

export const TYPE_PUBLICATION_LABELS: Record<TypePublication, string> = {
  OUVRAGE: "Ouvrage",
  NUMERO_REVUE: "Numéro de revue",
  AUTRE: "Autre publication",
};
export const TYPES_PUBLICATION = Object.keys(TYPE_PUBLICATION_LABELS) as TypePublication[];

const EN_COURS = "bg-status-orange/10 text-status-orange";
const FAIT = "bg-status-green/10 text-status-green";
const REFUS = "bg-status-red/10 text-status-red";
const NEUTRE = "bg-navy/5 text-status-neutral";

const STATUTS: Record<StatutPublication, { label: string; className: string }> = {
  DEPOSEE: { label: "Manuscrit reçu", className: EN_COURS },
  EN_LECTURE: { label: "En lecture", className: EN_COURS },
  A_REVISER: { label: "À réviser", className: EN_COURS },
  ACCEPTEE: { label: "Acceptée, à publier", className: EN_COURS },
  PUBLIEE: { label: "Publiée", className: FAIT },
  REJETEE: { label: "Rejetée", className: REFUS },
  RETIREE: { label: "Retirée", className: NEUTRE },
};
export const STATUTS_PUBLICATION = Object.keys(STATUTS) as StatutPublication[];
export const badgePublication = (statut: StatutPublication) => STATUTS[statut];

export const SENS_AVIS: Record<SensAvis, { label: string; className: string }> = {
  FAVORABLE: { label: "Favorable", className: FAIT },
  A_REVISER: { label: "À réviser", className: EN_COURS },
  DEFAVORABLE: { label: "Défavorable", className: REFUS },
};

export const TYPE_PIECE_LABELS: Record<TypePiecePublication, string> = {
  MANUSCRIT: "Manuscrit",
  RAPPORT_LECTURE: "Rapport de lecture",
  VERSION_FINALE: "Version finale",
};

/** Pièce admise à chaque étape : elle ne change plus après l'étape qui l'examine (miroir de ETATS_PIECES). */
export const PIECE_DE_L_ETAPE: Partial<Record<StatutPublication, TypePiecePublication>> = {
  DEPOSEE: "MANUSCRIT",
  A_REVISER: "MANUSCRIT",
  EN_LECTURE: "RAPPORT_LECTURE",
  ACCEPTEE: "VERSION_FINALE",
};

/** Type et, pour une revue, son nom et son numéro. */
export const natureDe = (p: NoticePublication) =>
  p.type === "NUMERO_REVUE" && p.revue ? [p.revue, p.numeroRevue].filter(Boolean).join(", ") : TYPE_PUBLICATION_LABELS[p.type];

// ── Suivi ──────────────────────────────────────────────────────────────────

export const estModifiable = (statut: StatutPublication) => statut === "DEPOSEE" || statut === "A_REVISER";
export const estRetirable = (statut: StatutPublication) =>
  ["DEPOSEE", "EN_LECTURE", "A_REVISER", "ACCEPTEE"].includes(statut);

/** Une révision compte pour le tour suivant : le manuscrit révisé se joint au tour déjà ouvert. */
export const aLaPiece = (p: PublicationDetail, type: TypePiecePublication) =>
  p.pieces.some((x) => x.type === type && x.tour === p.tour);

/** ISBN-13 : préfixe et clé de contrôle, comme dans l'API. */
export function isbnValide(saisie: string): boolean {
  const isbn = saisie.replace(/[\s-]/g, "");
  if (!/^97[89]\d{10}$/.test(isbn)) return false;
  const somme = isbn.split("").reduce((total, c, i) => total + Number(c) * (i % 2 === 0 ? 1 : 3), 0);
  return somme % 10 === 0;
}
