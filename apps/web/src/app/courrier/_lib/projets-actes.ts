import {
  BADGE_A_FAIRE,
  BADGE_DEFAVORABLE,
  BADGE_FAVORABLE,
  BADGE_NEUTRE,
} from "@/components/diplomes/signataire";
import type { ActionProjetActe, ProjetActeDetail, StatutProjetActe } from "@/lib/types/projets-actes";

export const PAGE_PROJETS = "/courrier/projets";
export const PAGE_MODELES = "/courrier/modeles";

/**
 * Valeurs par défaut de `PROJETS_ACTES_ROLES_REDACTION` et
 * `PROJETS_ACTES_ROLES_SIGNATURE` (API). `ADMIN` n'y a aucun accès.
 */
const ROLES_REDACTION = ["SECRETARIAT_CENTRAL"];
const ROLES_SIGNATURE = ["DIRECTEUR_GENERAL"];

export const peutRediger = (roles: readonly string[]) => ROLES_REDACTION.some((r) => roles.includes(r));
export const peutSigner = (roles: readonly string[]) => ROLES_SIGNATURE.some((r) => roles.includes(r));

/** Miroirs des limites de CreerProjetActeDto et DeciderProjetActeDto (API). */
export const OBJET_PROJET_MAX = 500;
export const CORPS_MAX = 100_000;
export const MOTIF_PROJET_MAX = 1000;

/** Miroirs des limites de CreerModeleActeDto (API). */
export const LIBELLE_MODELE_MAX = 200;

/** Champ d'un modèle que l'API remplace par l'objet du projet. */
export const CHAMP_OBJET = "{{objet}}";

export const texteDuModele = (corps: string, objet: string) => corps.split(CHAMP_OBJET).join(objet || "[objet]");

export const STATUT_PROJET_LABELS: Record<StatutProjetActe, string> = {
  BROUILLON: "En rédaction",
  SOUMIS: "À la signature",
  RENVOYE: "À reprendre",
  SIGNE: "Signé",
  ABANDONNE: "Abandonné",
};

export const STATUTS_PROJET = Object.keys(STATUT_PROJET_LABELS) as StatutProjetActe[];

/** Miroirs de STATUTS_EN_REDACTION et STATUTS_ABANDONNABLES (API). */
export const enRedaction = (statut: StatutProjetActe) => statut === "BROUILLON" || statut === "RENVOYE";
export const estAbandonnable = (statut: StatutProjetActe) => enRedaction(statut) || statut === "SOUMIS";

/** La couleur d'attente va à qui doit agir : la rédaction après un renvoi, l'autorité pour signer. */
export function badgeProjet(statut: StatutProjetActe, roles: readonly string[]) {
  const aFaire = (statut === "SOUMIS" && peutSigner(roles)) || (statut === "RENVOYE" && peutRediger(roles));
  const className = aFaire
    ? BADGE_A_FAIRE
    : statut === "SIGNE"
      ? BADGE_FAVORABLE
      : statut === "ABANDONNE"
        ? BADGE_DEFAVORABLE
        : BADGE_NEUTRE;
  return { label: STATUT_PROJET_LABELS[statut], className };
}

/** L'API refuse la décision d'un compte qui a rédigé une révision du projet. */
export const aRedige = (p: ProjetActeDetail, compteId: string) =>
  p.redacteurId === compteId || p.revisions.some((r) => r.auteurId === compteId);

const ETAPES: Record<ActionProjetActe, (revision: number) => string> = {
  CREATION: () => "Projet créé",
  REVISION: (n) => `Texte modifié, version ${n}`,
  SOUMISSION: (n) => `Version ${n} soumise à la signature`,
  RENVOI: () => "Renvoyé à la rédaction",
  SIGNATURE: (n) => `Version ${n} signée`,
  ABANDON: () => "Projet abandonné",
};

export const etapesProjet = (p: ProjetActeDetail) =>
  p.historique.map((e) => ({ label: ETAPES[e.action](e.revision), le: e.createdAt, detail: e.motif }));
