import type { NatureRequete, RequeteResponseDto, SousServiceIT, StatutRequete } from "@/lib/types/support-it";
import { ROLES_ESPACE_MESSAGES } from "@/app/messages/_lib/messages";

export const API_REQUETES = "/requetes";
export const PAGE_ASSISTANCE = "/assistance";

/** Minimum du DTO de l'API. */
export const DESCRIPTION_MIN = 5;

/** Tout le personnel : l'API exige une fiche du personnel, que les rôles ne disent pas. */
export const ROLES_ESPACE_ASSISTANCE = ROLES_ESPACE_MESSAGES;

/** Rôles à qui GET /requetes montre aussi les requêtes des autres (requete-access.helper.ts). */
export const voitCellesDesAutres = (roles: readonly string[]) =>
  ["ADMIN", "RESPONSABLE_IT", "TECHNICIEN"].some((r) => roles.includes(r));

/** Natures proposées, dites avec les mots de la personne qui a le problème. */
export const NATURE_LABELS: Record<NatureRequete, string> = {
  PANNE_MATERIEL: "Panne de matériel",
  RESEAU: "Internet ou réseau",
  ACCES_COMPTE: "Compte ou mot de passe",
  INSTALLATION_LOGICIEL: "Installation d'un logiciel",
  INCIDENT_SECURITE: "Incident de sécurité",
  AUTRE: "Autre demande",
};

export const NATURES = Object.keys(NATURE_LABELS) as NatureRequete[];

export const SOUS_SERVICE_LABELS: Record<SousServiceIT, string> = {
  CENTRE_INFORMATIQUE: "Centre informatique",
  CYBER: "Cyber",
  MAINTENANCE: "Maintenance",
};

/** Ce qu'on attend quand aucune intervention n'est enregistrée. */
export function attenteIntervention(r: RequeteResponseDto): string {
  if (r.statut === "CLOTUREE") return "Aucune intervention enregistrée.";
  if (r.technicien) return `En attente de l'intervention de ${r.technicien.prenom} ${r.technicien.nom}.`;
  const service = SOUS_SERVICE_LABELS[r.sousServiceCible];
  return r.statut === "OUVERTE"
    ? `La requête attend d'être prise en charge par le sous-service ${service}.`
    : `En attente de l'intervention d'un technicien du sous-service ${service}.`;
}

const BADGES: Record<StatutRequete, { label: string; className: string }> = {
  OUVERTE: { label: "En attente", className: "bg-status-orange/10 text-status-orange" },
  EN_COURS: { label: "En cours", className: "bg-status-neutral/10 text-status-neutral" },
  CLOTUREE: { label: "Clôturée", className: "bg-status-green/10 text-status-green" },
};

export const STATUTS = Object.keys(BADGES) as StatutRequete[];
export const badgeRequete = (statut: StatutRequete) => BADGES[statut];
