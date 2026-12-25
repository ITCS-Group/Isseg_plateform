import { Injectable } from '@nestjs/common';

const MINUTE_MS = 60_000;
/** Minutes conservées, minute en cours comprise. */
export const FENETRE_MINUTES = 5;
/** Bornes hautes des tranches de durée, en ms ; la dernière est ouverte. */
const BORNES_MS = [10, 25, 50, 100, 250, 500, 1_000, 2_500, 5_000, 10_000];
const ROUTES_MAX = 20;

export interface RequeteTerminee {
  /** Méthode et motif de la route (`GET /api/v1/etudiants/:id`), jamais l'URL reçue. */
  route: string;
  statut: number;
  dureeMs: number;
  interrompue: boolean;
}

interface Cumul {
  total: number;
  erreurs4xx: number;
  erreurs5xx: number;
  interrompues: number;
  dureeTotaleMs: number;
  tranches: number[];
}

export interface BilanHttp {
  requetes: number;
  erreurs4xx: number;
  erreurs5xx: number;
  interrompues: number;
  dureeMoyenneMs: number;
  /** Bornes hautes de tranche, donc valeurs arrondies vers le haut. */
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
}

const vide = (): Cumul => ({
  total: 0,
  erreurs4xx: 0,
  erreurs5xx: 0,
  interrompues: 0,
  dureeTotaleMs: 0,
  tranches: new Array<number>(BORNES_MS.length + 1).fill(0),
});

function ajouter(cible: Cumul, source: Cumul): void {
  cible.total += source.total;
  cible.erreurs4xx += source.erreurs4xx;
  cible.erreurs5xx += source.erreurs5xx;
  cible.interrompues += source.interrompues;
  cible.dureeTotaleMs += source.dureeTotaleMs;
  source.tranches.forEach((n, i) => (cible.tranches[i] += n));
}

function centile({ total, tranches }: Cumul, part: number): number {
  if (total === 0) return 0;
  const rang = Math.ceil(total * part);
  let vus = 0;
  const i = tranches.findIndex((n) => (vus += n) >= rang);
  return BORNES_MS[Math.min(i, BORNES_MS.length - 1)];
}

const bilan = (cumul: Cumul): BilanHttp => ({
  requetes: cumul.total,
  erreurs4xx: cumul.erreurs4xx,
  erreurs5xx: cumul.erreurs5xx,
  interrompues: cumul.interrompues,
  dureeMoyenneMs: cumul.total ? Math.round(cumul.dureeTotaleMs / cumul.total) : 0,
  p50Ms: centile(cumul, 0.5),
  p95Ms: centile(cumul, 0.95),
  p99Ms: centile(cumul, 0.99),
});

/**
 * Latence et erreurs HTTP des dernières minutes, en mémoire et propres à
 * l'instance. Durées comptées par tranches : la mémoire occupée dépend du
 * nombre de routes, pas du nombre de requêtes.
 */
@Injectable()
export class MesuresHttp {
  private readonly minutes = new Map<number, Map<string, Cumul>>();

  enregistrer({ route, statut, dureeMs, interrompue }: RequeteTerminee): void {
    const minute = Math.floor(Date.now() / MINUTE_MS);
    let routes = this.minutes.get(minute);
    if (!routes) {
      this.purger(minute);
      routes = new Map();
      this.minutes.set(minute, routes);
    }
    let cumul = routes.get(route);
    if (!cumul) routes.set(route, (cumul = vide()));

    cumul.total += 1;
    cumul.dureeTotaleMs += dureeMs;
    if (interrompue) cumul.interrompues += 1;
    else if (statut >= 500) cumul.erreurs5xx += 1;
    else if (statut >= 400) cumul.erreurs4xx += 1;
    const tranche = BORNES_MS.findIndex((borne) => dureeMs <= borne);
    cumul.tranches[tranche === -1 ? BORNES_MS.length : tranche] += 1;
  }

  /** Ensemble, puis routes les plus coûteuses (durée cumulée décroissante). */
  lire(): BilanHttp & { fenetreMinutes: number; routes: ({ route: string } & BilanHttp)[] } {
    this.purger(Math.floor(Date.now() / MINUTE_MS));
    const ensemble = vide();
    const parRoute = new Map<string, Cumul>();
    for (const routes of this.minutes.values()) {
      for (const [route, cumul] of routes) {
        ajouter(ensemble, cumul);
        let total = parRoute.get(route);
        if (!total) parRoute.set(route, (total = vide()));
        ajouter(total, cumul);
      }
    }
    return {
      fenetreMinutes: FENETRE_MINUTES,
      ...bilan(ensemble),
      routes: [...parRoute]
        .sort(([, a], [, b]) => b.dureeTotaleMs - a.dureeTotaleMs)
        .slice(0, ROUTES_MAX)
        .map(([route, cumul]) => ({ route, ...bilan(cumul) })),
    };
  }

  private purger(minute: number): void {
    for (const ancienne of this.minutes.keys()) {
      if (ancienne <= minute - FENETRE_MINUTES) this.minutes.delete(ancienne);
    }
  }
}
