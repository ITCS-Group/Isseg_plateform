import type { Etape } from "@/app/etudiant/_components/Etapes";
import type { LocalResume } from "@/components/LocalPicker";
import type {
  CorpsMetier,
  DemandeTravaux,
  DemandeTravauxDetail,
  StatutDevis,
  StatutTravaux,
  TypePieceTravaux,
} from "@/lib/types/travaux";

export const API_TRAVAUX = "/demandes-travaux";
/** Adresse aussi mise par l'API dans les notifications (`/travaux/<id>`). */
export const PAGE_TRAVAUX = "/travaux";
export const PAGE_DEVIS = "/travaux/devis";

/** Limites des DTO de l'API. */
export const EMPLACEMENT_MAX = 200;
export const TEXTE_TRAVAUX_MAX = 2000;
export const RAPPORT_MAX = 4000;
export const MOTIF_TRAVAUX_MAX = 500;
export const LIBELLE_LIGNE_MAX = 300;
export const LIGNES_MAX = 100;
export const OUVRIER_MAX = 120;
export const OUVRIERS_MAX = 20;

// ── Rôles : valeurs par défaut de TRAVAUX_ROLES_* (apps/api/src/travaux/travaux.config.ts) ──

const ROLES_TRAITEMENT: readonly string[] = ["CHARGE_TRAVAUX"];
const ROLES_VALIDATION: readonly string[] = ["DAF"];
const ROLES_LECTURE: readonly string[] = [...ROLES_TRAITEMENT, ...ROLES_VALIDATION, "DIRECTEUR_GENERAL"];

/**
 * Tout le personnel signale : l'API exige une fiche du personnel active, que
 * les rôles ne disent pas. Les étudiants et les parents ne signalent pas.
 */
export const ROLES_ESPACE_TRAVAUX: readonly string[] = [
  ...ROLES_LECTURE,
  "ADMIN",
  "SUPER_ADMIN",
  "DGA_ETUDES",
  "DGA_RECHERCHE",
  "CHEF_DEPARTEMENT",
  "CHEF_SECTION",
  "SECRETAIRE_DEPARTEMENT",
  "ENSEIGNANT",
  "SCOLARITE",
  "SECRETARIAT_CENTRAL",
  "RH",
  "COMPTABLE",
  "CONTROLEUR_FINANCIER",
  "AGENT_COMPTABLE",
  "RESPONSABLE_MARCHES",
  "BIBLIOTHECAIRE",
  "RESPONSABLE_BIBLIOTHEQUE",
  "RESPONSABLE_NUMERISATION",
  "DIRECTEUR_INNOVATION",
  "RESPONSABLE_PUBLICATIONS",
  "RESPONSABLE_IT",
  "TECHNICIEN",
];

const aUnRole = (roles: readonly string[], admis: readonly string[]) => admis.some((r) => roles.includes(r));
export const traiteTravaux = (roles: readonly string[]) => aUnRole(roles, ROLES_TRAITEMENT);
export const valideDevis = (roles: readonly string[]) => aUnRole(roles, ROLES_VALIDATION);
/** Voit toutes les demandes ; les autres, seulement leurs signalements. */
export const litTravaux = (roles: readonly string[]) => aUnRole(roles, ROLES_LECTURE);

// ── Libellés ───────────────────────────────────────────────────────────────

export const CORPS_METIER_LABELS: Record<CorpsMetier, string> = {
  PLOMBERIE: "Plomberie",
  ELECTRICITE: "Électricité",
  MACONNERIE: "Maçonnerie",
  AUTRE: "Autre",
};
export const CORPS_METIER = Object.keys(CORPS_METIER_LABELS) as CorpsMetier[];

const EN_COURS = "bg-status-orange/10 text-status-orange";
const FAIT = "bg-status-green/10 text-status-green";
const REFUS = "bg-status-red/10 text-status-red";

const STATUTS: Record<StatutTravaux, { label: string; className: string }> = {
  SIGNALEE: { label: "Signalée", className: EN_COURS },
  CONSTATEE: { label: "Devis à établir", className: EN_COURS },
  DEVIS_A_VALIDER: { label: "Devis à valider", className: EN_COURS },
  DEVIS_VALIDE: { label: "Travaux à lancer", className: EN_COURS },
  EN_EXECUTION: { label: "Travaux en cours", className: EN_COURS },
  TERMINEE: { label: "Terminée, à clore", className: EN_COURS },
  CLOTUREE: { label: "Close", className: FAIT },
  ANNULEE: { label: "Annulée", className: "bg-navy/5 text-status-neutral" },
};
export const STATUTS_TRAVAUX = Object.keys(STATUTS) as StatutTravaux[];
export const badgeTravaux = (statut: StatutTravaux) => STATUTS[statut];

export const badgeDevis = (statut: StatutDevis) =>
  ({
    A_VALIDER: { label: "À valider", className: EN_COURS },
    VALIDE: { label: "Validé", className: FAIT },
    REFUSE: { label: "Refusé", className: REFUS },
  })[statut];

export const BADGE_URGENT = { label: "Urgent", className: REFUS };

export const TYPE_PIECE_LABELS: Record<TypePieceTravaux, string> = {
  PHOTO: "Photo",
  DEVIS: "Devis du fournisseur",
  FACTURE: "Facture",
  RECU: "Reçu",
  RAPPORT: "Rapport signé",
  AUTRE: "Autre pièce",
};

export const TYPES_PIECE = (Object.keys(TYPE_PIECE_LABELS) as TypePieceTravaux[]).map((type) => ({
  type,
  label: TYPE_PIECE_LABELS[type],
}));

export const libelleLocal = (l: LocalResume) => `${l.code} — ${l.libelle}, ${l.batiment}`;

/** Où intervenir : le local du référentiel, précisé ou remplacé par un emplacement libre. */
export const lieuTravaux = (d: Pick<DemandeTravaux, "local" | "emplacement">) =>
  [d.local && libelleLocal(d.local), d.emplacement].filter(Boolean).join(" · ");

// ── Suivi ──────────────────────────────────────────────────────────────────

export const estFinie = (statut: StatutTravaux) => statut === "CLOTUREE" || statut === "ANNULEE";

/** Le chargé des travaux annule avant l'exécution ; le signalant, avant le constat. */
export function peutAnnuler(d: DemandeTravaux, userId: string, roles: readonly string[]): boolean {
  if (traiteTravaux(roles)) return ["SIGNALEE", "CONSTATEE", "DEVIS_A_VALIDER", "DEVIS_VALIDE"].includes(d.statut);
  return d.statut === "SIGNALEE" && d.signaleParId === userId;
}

/** Facture et reçu manquants à la clôture, attendus quand le devis validé n'est pas nul. */
export function piecesManquantes(d: DemandeTravauxDetail): TypePieceTravaux[] {
  const devis = d.devis.find((v) => v.statut === "VALIDE");
  if (!devis || !/[1-9]/.test(devis.montantTotal)) return [];
  return (["FACTURE", "RECU"] as const).filter((type) => !d.pieces.some((p) => p.type === type));
}

/** Étapes datées par l'API ; l'annulation ne l'est pas, elle s'affiche à part. */
export function etapesTravaux(d: DemandeTravauxDetail) {
  const etapes: (Omit<Etape, "le"> & { le: string | null })[] = [
    {
      label: "Signalement",
      le: d.createdAt,
      par: d.signalePar,
      detail: d.signalantExterne && `Pour ${d.signalantExterne}`,
    },
    { label: "Constat sur place", le: d.constateLe, par: d.constatePar, detail: d.constat },
    ...d.devis.flatMap((v) => [
      { label: `Devis n° ${v.rang} établi`, le: v.soumisLe, par: v.etabliPar },
      {
        label: `Devis n° ${v.rang} ${v.statut === "VALIDE" ? "validé" : "refusé"}`,
        le: v.decideLe,
        par: v.decidePar,
        detail: v.motifRefus,
      },
    ]),
    { label: "Début des travaux", le: d.executionLe, detail: d.ouvriers.join("\n") },
    { label: "Rapport d'intervention", le: d.termineLe, detail: d.rapport },
    { label: "Clôture", le: d.clotureLe, par: d.cloturePar },
  ];
  return etapes
    .filter((e): e is typeof e & { le: string } => !!e.le)
    .sort((a, b) => a.le.localeCompare(b.le));
}
