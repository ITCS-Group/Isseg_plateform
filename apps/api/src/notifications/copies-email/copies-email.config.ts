import { CategorieNotification } from '@prisma/client';

/**
 * Copie des notifications par e-mail, facultative et désactivée par défaut.
 *
 * Aucune source ne dit quelles notifications doivent partir par e-mail : le
 * choix est laissé à la configuration.
 * - `NOTIFICATIONS_EMAIL_CATEGORIES` : catégories copiées, séparées par des
 *   virgules ; absente ou vide, aucun e-mail n'est demandé ;
 * - `NOTIFICATIONS_EMAIL_URL_PORTAIL` : adresse publique du portail, pour le
 *   lien placé dans le message ; absente, l'e-mail n'a pas de lien.
 *
 * Valeurs contrôlées au démarrage par `config/env.validation.ts`, sans jamais
 * être citées.
 */
export interface ConfigCopiesEmail {
  categories: ReadonlySet<CategorieNotification>;
  /** Sans `/` final. */
  urlPortail?: string;
}

export const VARIABLE_CATEGORIES = 'NOTIFICATIONS_EMAIL_CATEGORIES';
export const VARIABLE_URL_PORTAIL = 'NOTIFICATIONS_EMAIL_URL_PORTAIL';

const CONNUES = new Set<string>(Object.values(CategorieNotification));

function lire(env: Record<string, unknown>, cle: string): string {
  const valeur = env[cle];
  return typeof valeur === 'string' ? valeur.trim() : '';
}

function decouper(valeur: string): string[] {
  return valeur
    .split(',')
    .map((categorie) => categorie.trim())
    .filter(Boolean);
}

/** URL http(s) sans identifiants, paramètres ni ancre, sinon `null`. */
function adresse(valeur: string): string | null {
  const url = URL.parse(valeur);
  if (!url || !['http:', 'https:'].includes(url.protocol)) return null;
  if (url.username || url.password || url.search || url.hash) return null;
  return url.href.replace(/\/+$/, '');
}

export function lireConfigCopiesEmail(env: Record<string, unknown>): ConfigCopiesEmail {
  const urlPortail = adresse(lire(env, VARIABLE_URL_PORTAIL));
  return {
    categories: new Set(
      decouper(lire(env, VARIABLE_CATEGORIES)).filter((c): c is CategorieNotification => CONNUES.has(c)),
    ),
    ...(urlPortail !== null && { urlPortail }),
  };
}

/** Anomalies bloquantes, une par variable fautive. */
export function listerAnomaliesConfigCopiesEmail(env: Record<string, unknown>): string[] {
  const anomalies: string[] = [];
  if (decouper(lire(env, VARIABLE_CATEGORIES)).some((c) => !CONNUES.has(c))) {
    anomalies.push(`${VARIABLE_CATEGORIES} : catégories attendues parmi ${[...CONNUES].join(', ')}`);
  }
  const url = lire(env, VARIABLE_URL_PORTAIL);
  if (url !== '' && adresse(url) === null) {
    anomalies.push(`${VARIABLE_URL_PORTAIL} : URL http(s) attendue, sans identifiants ni paramètres`);
  }
  return anomalies;
}
