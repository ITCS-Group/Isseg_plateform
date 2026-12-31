/**
 * Passage automatique des alertes de retard : marchés (F-06), subventions (F-05)
 * et étapes des circuits (C-04).
 *
 * - `ALERTES_AUTOMATIQUES` (défaut `false`) : active le passage ;
 * - `ALERTES_INTERVALLE_MINUTES` (défaut 60, de 5 à 1440) : délai entre
 *   deux passages. Il ne règle pas la fréquence des alertes d'un même dossier,
 *   fixée par `MARCHES_ALERTE_INTERVALLE_JOURS`,
 *   `SUBVENTIONS_ALERTE_INTERVALLE_JOURS` et
 *   `CIRCUITS_RELANCE_INTERVALLE_JOURS`.
 *
 * Une valeur invalide bloque le démarrage (`config/env.validation.ts`), sans
 * jamais être citée.
 */

export interface ConfigAlertesAutomatiques {
  actives: boolean;
  intervalleMs: number;
}

export const CONFIG_ALERTES_AUTOMATIQUES = Symbol('CONFIG_ALERTES_AUTOMATIQUES');

export const INTERVALLE_MINUTES_DEFAUT = 60;
const INTERVALLE_MINUTES_MIN = 5;
const INTERVALLE_MINUTES_MAX = 1440;

const VARIABLE_ACTIVES = 'ALERTES_AUTOMATIQUES';
const VARIABLE_INTERVALLE = 'ALERTES_INTERVALLE_MINUTES';

function lire(env: Record<string, unknown>, cle: string): string {
  const valeur = env[cle];
  return typeof valeur === 'string' ? valeur.trim() : '';
}

function minutes(valeur: string): number | null {
  if (!/^\d+$/.test(valeur)) return null;
  const n = Number(valeur);
  return n >= INTERVALLE_MINUTES_MIN && n <= INTERVALLE_MINUTES_MAX ? n : null;
}

export function lireConfigAlertesAutomatiques(env: Record<string, unknown>): ConfigAlertesAutomatiques {
  return {
    actives: lire(env, VARIABLE_ACTIVES).toLowerCase() === 'true',
    intervalleMs: (minutes(lire(env, VARIABLE_INTERVALLE)) ?? INTERVALLE_MINUTES_DEFAUT) * 60_000,
  };
}

/** Anomalies bloquantes, une par variable fautive, sans sa valeur. */
export function listerAnomaliesConfigAlertesAutomatiques(env: Record<string, unknown>): string[] {
  const anomalies: string[] = [];
  if (!['', 'true', 'false'].includes(lire(env, VARIABLE_ACTIVES).toLowerCase())) {
    anomalies.push(`${VARIABLE_ACTIVES} : true ou false attendu`);
  }
  const intervalle = lire(env, VARIABLE_INTERVALLE);
  if (intervalle !== '' && minutes(intervalle) === null) {
    anomalies.push(
      `${VARIABLE_INTERVALLE} : entier attendu entre ${INTERVALLE_MINUTES_MIN} et ${INTERVALLE_MINUTES_MAX}`,
    );
  }
  return anomalies;
}
