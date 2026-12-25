/**
 * Observabilité de l'API (audit du 25/12/2026, P1.1) : format des journaux et
 * suivi des requêtes HTTP.
 *
 * Même organisation que `limitation/limitation.config.ts` : lecture d'un côté,
 * anomalies bloquantes au démarrage de l'autre, sans jamais citer de valeur.
 */

export type FormatJournal = 'json' | 'texte';
export type SuiviRequetes = 'toutes' | 'anomalies';

export interface ConfigObservabilite {
  /** `json` : une ligne JSON par message, pour un collecteur de journaux. */
  format: FormatJournal;
  /** `anomalies` : seules les requêtes lentes ou en erreur 5xx sont écrites. */
  requetes: SuiviRequetes;
  /** Durée à partir de laquelle une requête HTTP est signalée comme lente. */
  requeteLenteMs: number;
}

const LENTE_DEFAUT_MS = 2_000;
const LENTE_MIN_MS = 50;
const LENTE_MAX_MS = 600_000;

function lire(env: Record<string, unknown>, cle: string): string {
  const valeur = env[cle];
  return typeof valeur === 'string' ? valeur.trim().toLowerCase() : '';
}

const estFormat = (v: string): v is FormatJournal => v === 'json' || v === 'texte';
const estSuivi = (v: string): v is SuiviRequetes => v === 'toutes' || v === 'anomalies';
const estDuree = (v: string): boolean =>
  /^\d+$/.test(v) && Number(v) >= LENTE_MIN_MS && Number(v) <= LENTE_MAX_MS;

export function lireConfigObservabilite(env: Record<string, unknown>): ConfigObservabilite {
  const format = lire(env, 'LOG_FORMAT');
  const requetes = lire(env, 'LOG_REQUETES');
  const lente = lire(env, 'LOG_REQUETE_LENTE_MS');
  return {
    format: estFormat(format) ? format : env.NODE_ENV === 'production' ? 'json' : 'texte',
    requetes: estSuivi(requetes) ? requetes : 'toutes',
    requeteLenteMs: estDuree(lente) ? Number(lente) : LENTE_DEFAUT_MS,
  };
}

export function listerAnomaliesConfigObservabilite(env: Record<string, unknown>): string[] {
  const format = lire(env, 'LOG_FORMAT');
  const requetes = lire(env, 'LOG_REQUETES');
  const lente = lire(env, 'LOG_REQUETE_LENTE_MS');
  return [
    ...(format === '' || estFormat(format) ? [] : ['LOG_FORMAT : json ou texte attendu']),
    ...(requetes === '' || estSuivi(requetes) ? [] : ['LOG_REQUETES : toutes ou anomalies attendu']),
    ...(lente === '' || estDuree(lente)
      ? []
      : [`LOG_REQUETE_LENTE_MS : entier attendu entre ${LENTE_MIN_MS} et ${LENTE_MAX_MS}`]),
  ];
}
