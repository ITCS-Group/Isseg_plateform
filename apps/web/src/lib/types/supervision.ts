/** Miroirs de l'état de santé, de la supervision et de l'outbox (apps/api/src/{observabilite,outbox}/dto). */

export type EtatComposant = "ok" | "lent" | "indisponible" | "inactif" | "inconnu";

export interface Sante {
  statut: "ok" | "degrade" | "indisponible";
  composants: { postgresql: EtatComposant; redis: EtatComposant; worker: EtatComposant };
}

interface BilanHttp {
  requetes: number;
  erreurs4xx: number;
  erreurs5xx: number;
  dureeMoyenneMs: number;
  p50Ms: number;
  p95Ms: number;
}

export interface FileTraitement {
  file: string;
  /** `null` : inconnu. */
  consommateurs: number | null;
  enAttente: number;
  enCours: number;
  differes: number;
  enEchec: number;
}

/** Mesures HTTP et connexions propres à l'instance qui répond. `null` : ne répond pas. */
export interface Supervision {
  instance: string;
  demarreeLe: string;
  http: BilanHttp & { fenetreMinutes: number; routes: (BilanHttp & { route: string })[] };
  postgresql: {
    latenceMs: number;
    pool: { ouvertes: number; occupees: number; enAttente: number };
    requetesLentes: number;
  } | null;
  redis: { latenceMs: number; memoireOctets: number; memoireMaxOctets: number } | null;
  files: FileTraitement[] | null;
  outbox: {
    relaisActif: boolean;
    enAttente: number;
    enCours: number;
    enEchec: number;
    attenteMaxS: number;
  } | null;
}

export interface EvenementOutbox {
  id: string;
  eventType: string;
  status: "PENDING" | "PROCESSING" | "PROCESSED" | "FAILED";
  attempts: number;
  lastError: string | null;
  createdAt: string;
}
