import { suivreAction } from "./actions-en-cours";
import { API_URL, ApiError } from "./apiError";

/**
 * Renouvellement du jeton d'accès (15 min) pendant une session ouverte.
 *
 * Il se fait sous les écrans : le store garde le jeton reçu à la connexion, qui
 * désigne la session, et chaque requête part avec le jeton à jour. Changer le
 * jeton du store relancerait tous les chargements qui en dépendent et pourrait
 * démonter un formulaire en cours de saisie.
 */
interface Session {
  /** Jeton détenu par le store et passé par les écrans. */
  initial: string;
  actuel: string;
  /** Instant (performance.now) à partir duquel `actuel` est à renouveler d'avance. */
  perimeA: number;
}

/** Au-delà, le renouvellement est abandonné : jamais d'attente sans fin. */
const DELAI_RENOUVELLEMENT_MS = 30_000;
/** Marge avant l'expiration, pour ne pas envoyer deux fois un gros fichier. */
const MARGE_MS = 30_000;

export const MESSAGE_SESSION_EXPIREE = "Votre session a expiré. Reconnectez-vous.";

let session: Session | null = null;
let renouvellement: Promise<string> | null = null;
let surExpiration: () => void = () => {};

/** Contenu lisible du jeton. Non vérifié : l'API reste seule juge de sa validité. */
function lireJeton(jeton: string): { sub?: string; iat?: number; exp?: number } {
  try {
    return JSON.parse(atob(jeton.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
  } catch {
    return {};
  }
}

/** Calculé sur la durée de vie du jeton : l'horloge du poste peut être fausse. */
function calculerPeremption(jeton: string): number {
  const { iat, exp } = lireJeton(jeton);
  if (!iat || !exp) return Infinity;
  const duree = (exp - iat) * 1000;
  return performance.now() + duree - Math.min(MARGE_MS, duree / 2);
}

export function ouvrirSession(jeton: string): void {
  session = { initial: jeton, actuel: jeton, perimeA: calculerPeremption(jeton) };
}

export function fermerSession(): void {
  session = null;
}

/** Appelé quand l'API refuse le renouvellement : la reconnexion est nécessaire. */
export function definirSurExpiration(action: () => void): void {
  surExpiration = action;
}

/**
 * POST /auth/refresh. Le jeton de renouvellement (cookie) est à usage unique et
 * partagé par tous les onglets : le verrou du navigateur évite que deux onglets
 * le présentent en même temps, ce qui déconnecterait l'un des deux.
 */
export async function demanderJeton(): Promise<string> {
  const demander = async () => {
    const res = await fetch(`${API_URL}/auth/refresh`, {
      method: "POST",
      credentials: "include",
      signal: AbortSignal.timeout(DELAI_RENOUVELLEMENT_MS),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new ApiError(res.status, data.message ?? res.statusText);
    return data.accessToken as string;
  };
  // Absent hors contexte sécurisé (HTTP simple ailleurs que sur localhost).
  return navigator.locks ? navigator.locks.request("isseg-renouvellement-session", demander) : demander();
}

/** Renouvelle le jeton de la session donnée ; un seul appel à la fois. */
function renouveler(cible: Session): Promise<string> {
  renouvellement ??= (async () => {
    try {
      const jeton = await demanderJeton();
      // Un autre compte s'est connecté dans un autre onglet (cookie commun) : ne
      // jamais poursuivre l'action de l'un sous l'identité de l'autre.
      if (lireJeton(jeton).sub !== lireJeton(cible.initial).sub) {
        throw new ApiError(401, MESSAGE_SESSION_EXPIREE);
      }
      cible.actuel = jeton;
      cible.perimeA = calculerPeremption(jeton);
      return jeton;
    } catch (e) {
      if (!(e instanceof ApiError)) throw e;
      if (e.status !== 401) {
        throw new ApiError(e.status, "Votre session n'a pas pu être renouvelée. Réessayez dans une minute.");
      }
      if (session === cible) surExpiration();
      throw new ApiError(401, MESSAGE_SESSION_EXPIREE);
    } finally {
      renouvellement = null;
    }
  })();
  return renouvellement;
}

/**
 * `fetch` authentifié. Un 401 de l'API est émis avant tout traitement : la
 * requête est donc rejouée une fois, sans risque de double écriture, après
 * renouvellement du jeton. Un jeton étranger à la session part tel quel.
 * Les écritures sont signalées à l'écran le temps de la réponse.
 */
export function fetchAvecSession(
  chemin: string,
  init: RequestInit & { headers?: Record<string, string> },
  jeton: string | null | undefined,
): Promise<Response> {
  const lecture = !init.method || init.method === "GET";
  return lecture ? envoyerRequete(chemin, init, jeton) : suivreAction(() => envoyerRequete(chemin, init, jeton));
}

async function envoyerRequete(
  chemin: string,
  init: RequestInit & { headers?: Record<string, string> },
  jeton: string | null | undefined,
): Promise<Response> {
  const envoyer = (j: string | null | undefined) =>
    fetch(`${API_URL}${chemin}`, {
      ...init,
      headers: { ...(j ? { Authorization: `Bearer ${j}` } : {}), ...init.headers },
    });

  const cible = session;
  if (!cible || jeton !== cible.initial) return envoyer(jeton);

  const utilise = performance.now() >= cible.perimeA ? await renouveler(cible) : cible.actuel;
  const res = await envoyer(utilise);
  if (res.status !== 401 || session !== cible) return res;
  // Une autre requête a pu renouveler le jeton entre-temps.
  return envoyer(cible.actuel !== utilise ? cible.actuel : await renouveler(cible));
}
