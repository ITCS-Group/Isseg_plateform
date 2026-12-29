import { formatMontant } from "@/app/finance/_lib/engagements";
import type { GroupeElectrogene } from "@/lib/types/energie";

export const API_GROUPES = "/groupes-electrogenes";
export const API_COUPURES = "/coupures-courant";
/** Adresse aussi mise par l'API dans l'alerte de carburant bas. */
export const PAGE_GROUPES = "/energie/groupes-electrogenes";
export const PAGE_COUPURES = "/energie/coupures";

/** Limites des DTO de l'API. */
export const LIBELLE_GROUPE_MAX = 200;
export const OBSERVATIONS_MAX = 1000;
export const MOTIF_ENERGIE_MAX = 500;
export const CODE_GROUPE_PATTERN = "[A-Za-z0-9][A-Za-z0-9_\\-]{0,29}";

// Valeurs par défaut de ENERGIE_ROLES_* (apps/api/src/energie/energie.config.ts).
const ROLES_SAISIE: readonly string[] = ["CHARGE_TRAVAUX"];
const ROLES_GESTION: readonly string[] = ["ADMIN", "CHARGE_TRAVAUX"];
export const ROLES_ESPACE_ENERGIE: readonly string[] = ["CHARGE_TRAVAUX", "ADMIN", "DAF", "DIRECTEUR_GENERAL"];
export const saisitEnergie = (roles: readonly string[]) => ROLES_SAISIE.some((r) => roles.includes(r));
export const gereGroupes = (roles: readonly string[]) => ROLES_GESTION.some((r) => roles.includes(r));

// ── Volumes ────────────────────────────────────────────────────────────────

/** « 320,5 » devient « 320.5 » ; `null` si l'API refuserait la valeur. Zéro est admis : un réservoir peut être vide. */
export function lireLitres(saisie: string): string | null {
  const litres = saisie.replace(/\s/g, "").replace(",", ".");
  return /^\d{1,10}(\.\d{1,2})?$/.test(litres) ? litres : null;
}

/** Mêmes séparateurs que les montants. */
export const formatLitres = (litres: string) => formatMontant(litres).replace(/GNF$/, "L");

/** Remplissage en pourcentage, pour l'affichage seulement. */
export const remplissage = (g: GroupeElectrogene) =>
  g.niveauActuelLitres === null
    ? 0
    : Math.min(100, Math.round((Number(g.niveauActuelLitres) / Number(g.capaciteLitres)) * 100));

export function badgeGroupe(g: GroupeElectrogene) {
  if (!g.actif) return { label: "Hors service", className: "bg-navy/5 text-status-neutral" };
  if (g.alerteActive) return { label: "Carburant bas", className: "bg-status-red/10 text-status-red" };
  return g.niveauActuelLitres === null
    ? { label: "Aucun relevé", className: "bg-status-orange/10 text-status-orange" }
    : { label: "Niveau suffisant", className: "bg-status-green/10 text-status-green" };
}

// ── Dates et durées ────────────────────────────────────────────────────────

const deux = (n: number) => String(n).padStart(2, "0");

/** Date et heure du navigateur pour un `<input type="datetime-local">`. */
export function heureLocale(date: Date): string {
  const jour = `${date.getFullYear()}-${deux(date.getMonth() + 1)}-${deux(date.getDate())}`;
  return `${jour}T${deux(date.getHours())}:${deux(date.getMinutes())}`;
}

/** Heure saisie, en ISO pour l'API. */
export const versIso = (saisie: string) => new Date(saisie).toISOString();

/** Début ou fin d'un jour saisi (AAAA-MM-JJ), en ISO. */
export const debutDuJour = (jour: string) => versIso(`${jour}T00:00:00`);
export const finDuJour = (jour: string) => versIso(`${jour}T23:59:59`);

export function formatDuree(minutes: number): string {
  const heures = Math.floor(minutes / 60);
  if (heures === 0) return `${minutes} min`;
  return minutes % 60 ? `${heures} h ${deux(minutes % 60)}` : `${heures} h`;
}

/**
 * Après une panne réseau, la saisie a pu être enregistrée. Envoyée avec une clé
 * (`protege`), elle se renvoie sans doublon ; sinon, l'écran invite à vérifier.
 */
export const messageEcriture = (error: string, protege: boolean) =>
  !error.startsWith("Erreur réseau")
    ? error
    : protege
      ? "Erreur réseau : vérifiez votre connexion, puis renvoyez sans rien changer. La saisie ne sera pas enregistrée deux fois."
      : "Erreur réseau : actualisez la page pour vérifier que la saisie n'est pas déjà enregistrée avant de recommencer.";
