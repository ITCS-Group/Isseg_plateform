import type { PrismaClient } from '@prisma/client';

export type Metriques = Awaited<ReturnType<PrismaClient['$metrics']['json']>>;

/** État du pool et attente d'une connexion, mesurés par le moteur Prisma. */
export interface EtatPool {
  ouvertes: number;
  occupees: number;
  libres: number;
  /** Requêtes en attente d'une connexion à cet instant. */
  enAttente: number;
  /** Attente d'une connexion depuis `depuis`. */
  attente: { depuis: string; requetes: number; moyenneMs: number; p95Ms: number };
}

interface Releve {
  date: number;
  tranches: [number, number][];
  somme: number;
  total: number;
}

const HISTOGRAMME = 'prisma_client_queries_wait_histogram_ms';
const jauge = (m: Metriques, cle: string): number =>
  Math.max(0, m.gauges.find((g) => g.key === cle)?.value ?? 0);

export function relever(m: Metriques, date = Date.now()): Releve {
  const valeur = m.histograms.find((h) => h.key === HISTOGRAMME)?.value;
  return {
    date,
    tranches: valeur?.buckets ?? [],
    somme: valeur?.sum ?? 0,
    total: valeur?.count ?? 0,
  };
}

/**
 * Attente entre deux relevés : les compteurs de Prisma partent du démarrage et
 * masqueraient, après quelques jours, une saturation récente.
 *
 * Une tranche `[borne, n]` compte les attentes jusqu'à `borne` ms : le p95
 * renvoyé est cette borne, donc arrondi vers le haut.
 */
export function etatPool(m: Metriques, reference: Releve): EtatPool {
  const actuel = relever(m);
  const total = actuel.total - reference.total;
  const rang = Math.ceil(total * 0.95);
  let vus = 0;
  const i = actuel.tranches.findIndex(
    ([, n], k) => (vus += n - (reference.tranches[k]?.[1] ?? 0)) >= rang,
  );
  // -1 : attente au-delà de la dernière borne.
  const borne = actuel.tranches[i < 0 ? actuel.tranches.length - 1 : i]?.[0] ?? 0;
  return {
    ouvertes: jauge(m, 'prisma_pool_connections_open'),
    occupees: jauge(m, 'prisma_pool_connections_busy'),
    libres: jauge(m, 'prisma_pool_connections_idle'),
    enAttente: jauge(m, 'prisma_client_queries_wait'),
    attente: {
      depuis: new Date(reference.date).toISOString(),
      requetes: total,
      moyenneMs: total > 0 ? Math.round(((actuel.somme - reference.somme) / total) * 10) / 10 : 0,
      p95Ms: total > 0 ? borne : 0,
    },
  };
}
