/**
 * Configuration des documents générés côté API (chantier B-06a).
 *
 * Sur le modèle de `lms-moodle/moodle.config.ts` :
 * - `lireConfigDocuments` construit la configuration d'exécution (appelée par
 *   `config/configuration.ts`) ;
 * - `listerAnomaliesConfigDocuments` refuse au démarrage une configuration
 *   incohérente (appelée par `config/env.validation.ts`). Aucun message ne
 *   contient la valeur d'une variable.
 *
 * Variable :
 * - DOCUMENTS_SERVICE_SECRET : secret partagé avec le worker (en-tête
 *   `X-Service-Token`), même valeur des deux côtés. Facultatif : sans lui,
 *   les routes internes répondent 503 et aucun document n'est généré, mais
 *   l'API démarre (les demandes restent à l'état DEMANDE, rien n'est perdu).
 *   Avec NODE_ENV=production : 32 caractères au moins, valeur CHANGE_ME…
 *   refusée.
 */

export interface ConfigDocuments {
  /** Secret attendu du worker ; `null` : routes internes fermées (503). */
  secretService: string | null;
}

export const LONGUEUR_MIN_SECRET_DOCUMENTS_PRODUCTION = 32;

function lire(env: Record<string, unknown>, cle: string): string {
  const valeur = env[cle];
  return typeof valeur === 'string' ? valeur.trim() : '';
}

export function lireConfigDocuments(env: Record<string, unknown>): ConfigDocuments {
  const secret = lire(env, 'DOCUMENTS_SERVICE_SECRET');
  return { secretService: secret === '' ? null : secret };
}

/** Anomalies bloquantes (une entrée par problème, sans valeur). */
export function listerAnomaliesConfigDocuments(env: Record<string, unknown>): string[] {
  const anomalies: string[] = [];
  const secret = lire(env, 'DOCUMENTS_SERVICE_SECRET');
  if (secret === '') return anomalies;

  // eslint-disable-next-line no-control-regex
  if (/[\x00-\x1f\x7f]/.test(secret)) {
    anomalies.push('DOCUMENTS_SERVICE_SECRET : aucun caractère de contrôle accepté');
  }
  if (env.NODE_ENV === 'production') {
    if (/^change_me/i.test(secret)) {
      anomalies.push("DOCUMENTS_SERVICE_SECRET : valeur d'exemple non remplacée");
    } else if (secret.length < LONGUEUR_MIN_SECRET_DOCUMENTS_PRODUCTION) {
      anomalies.push(
        `DOCUMENTS_SERVICE_SECRET : trop court (minimum ${LONGUEUR_MIN_SECRET_DOCUMENTS_PRODUCTION} caractères)`,
      );
    }
  }
  return anomalies;
}
