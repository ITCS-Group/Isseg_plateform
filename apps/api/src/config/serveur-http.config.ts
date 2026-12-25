import type { Server } from 'node:http';

/**
 * Connexions HTTP inactives (test de charge du 25/12/2026).
 *
 * Node ferme par défaut une connexion inactive après 5 s. Un proxy inverse ou
 * un client qui la réutilise au même instant reçoit une coupure au lieu d'une
 * réponse. L'API doit donc la garder ouverte plus longtemps que le proxy, dont
 * le délai usuel est de 60 s.
 */
const CLE = 'HTTP_CONNEXION_INACTIVE_S';
const DEFAUT_S = 65;
const MIN_S = 5;
const MAX_S = 600;

export interface ConfigServeurHttp {
  connexionInactiveMs: number;
}

function lire(env: Record<string, unknown>): string {
  const valeur = env[CLE];
  return typeof valeur === 'string' ? valeur.trim() : '';
}

const estDuree = (v: string): boolean =>
  /^\d+$/.test(v) && Number(v) >= MIN_S && Number(v) <= MAX_S;

export function lireConfigServeurHttp(env: Record<string, unknown>): ConfigServeurHttp {
  const valeur = lire(env);
  return { connexionInactiveMs: (estDuree(valeur) ? Number(valeur) : DEFAUT_S) * 1_000 };
}

export function listerAnomaliesConfigServeurHttp(env: Record<string, unknown>): string[] {
  const valeur = lire(env);
  return valeur === '' || estDuree(valeur)
    ? []
    : [`${CLE} : entier attendu entre ${MIN_S} et ${MAX_S}`];
}

export function reglerServeurHttp(
  serveur: Pick<Server, 'keepAliveTimeout'>,
  { connexionInactiveMs }: ConfigServeurHttp,
): void {
  serveur.keepAliveTimeout = connexionInactiveMs;
}
