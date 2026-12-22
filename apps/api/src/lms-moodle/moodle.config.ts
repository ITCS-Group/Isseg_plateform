/**
 * Configuration de l'intégration Moodle côté API (chantier B-10b).
 *
 * Deux fonctions partagent les mêmes règles, sur le modèle de
 * `storage/storage.config.ts` :
 * - `lireConfigMoodle` construit la configuration d'exécution (appelée par
 *   `config/configuration.ts`) ;
 * - `listerAnomaliesConfigMoodle` refuse au démarrage une configuration
 *   incohérente (appelée par `config/env.validation.ts`), dans tous les
 *   environnements : une valeur mal saisie n'est jamais remplacée en silence.
 *
 * `LMS_MOODLE_ACTIF` vaut `false` par défaut : l'API n'écrit alors aucun
 * événement de synchronisation et le comportement métier reste strictement
 * celui d'avant l'intégration. Aucun message d'anomalie ne contient la valeur
 * d'une variable.
 */

export interface ConfigMoodle {
  /** Synchronisation vers Moodle activée (`LMS_MOODLE_ACTIF=true`). */
  actif: boolean;
  /**
   * URL publique du site Moodle, sans barre finale (ex.
   * `https://moodle.isseg.edu.gn`), utilisée pour construire les liens vers
   * les cours. `null` si la variable est absente.
   */
  urlPublique: string | null;
}

const VALEURS_VRAIES = ['true', '1', 'oui'];
const VALEURS_FAUSSES = ['false', '0', 'non'];

function lire(env: Record<string, unknown>, cle: string): string {
  const valeur = env[cle];
  return typeof valeur === 'string' ? valeur.trim() : '';
}

/** URL http(s) sans identifiants, paramètres ni fragment, sinon `null`. */
function analyserUrl(valeur: string): URL | null {
  let url: URL;
  try {
    url = new URL(valeur);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  if (url.username !== '' || url.password !== '') return null;
  if (url.search !== '' || url.hash !== '') return null;
  return url;
}

export function lireConfigMoodle(env: Record<string, unknown>): ConfigMoodle {
  const urlPublique = lire(env, 'MOODLE_URL_PUBLIQUE').replace(/\/+$/, '');
  return {
    actif: VALEURS_VRAIES.includes(lire(env, 'LMS_MOODLE_ACTIF').toLowerCase()),
    urlPublique: urlPublique === '' ? null : urlPublique,
  };
}

/**
 * Anomalies bloquantes de la configuration Moodle (une entrée par problème,
 * sans valeur). Liste vide si la configuration est utilisable.
 */
export function listerAnomaliesConfigMoodle(env: Record<string, unknown>): string[] {
  const anomalies: string[] = [];
  const actifBrut = lire(env, 'LMS_MOODLE_ACTIF').toLowerCase();

  if (
    actifBrut !== '' &&
    !VALEURS_VRAIES.includes(actifBrut) &&
    !VALEURS_FAUSSES.includes(actifBrut)
  ) {
    anomalies.push('LMS_MOODLE_ACTIF : valeur attendue true ou false');
  }

  const url = lire(env, 'MOODLE_URL_PUBLIQUE');
  if (url === '') {
    if (VALEURS_VRAIES.includes(actifBrut)) {
      anomalies.push('MOODLE_URL_PUBLIQUE : absent ou vide (obligatoire avec LMS_MOODLE_ACTIF=true)');
    }
    return anomalies;
  }

  const analysee = analyserUrl(url);
  if (analysee === null) {
    anomalies.push(
      'MOODLE_URL_PUBLIQUE : URL http(s) attendue, sans identifiants, paramètres ni fragment',
    );
  } else if (env.NODE_ENV === 'production' && analysee.protocol !== 'https:') {
    anomalies.push('MOODLE_URL_PUBLIQUE : https obligatoire en production');
  }

  return anomalies;
}
