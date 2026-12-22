/**
 * Validation des variables d'environnement au démarrage de l'API.
 *
 * Règle `docs/REGLES_IMPLEMENTATION.md` § 5.4 : l'application refuse de
 * démarrer en production si un secret est absent ou garde sa valeur
 * d'exemple. Hors production, ces contrôles ne sont pas appliqués : les
 * valeurs de repli de `configuration.ts` restent utilisables pour le
 * développement et les tests.
 *
 * Seule exception : la configuration du stockage de fichiers est contrôlée
 * dans tous les environnements (`storage/storage.config.ts`), car un pilote
 * incomplet (Supabase sans URL, type sans signature connue) ne peut
 * fonctionner nulle part.
 *
 * Utilisée via l'option `validate` de `ConfigModule.forRoot` (app.module.ts).
 * Les messages d'erreur ne contiennent jamais la valeur des variables.
 */

import { listerAnomaliesConfigStockage } from '../storage/storage.config';

/** Longueur minimale exigée pour un secret JWT en production. */
export const MIN_SECRET_LENGTH = 32;

/** Préfixe des valeurs d'exemple (`.env.example`, valeurs de repli). */
const PLACEHOLDER_PREFIX = 'CHANGE_ME';

const JWT_SECRET_KEYS = ['JWT_SECRET', 'JWT_REFRESH_SECRET'] as const;

function readString(config: Record<string, unknown>, key: string): string {
  const value = config[key];
  return typeof value === 'string' ? value.trim() : '';
}

/**
 * Retourne la liste des anomalies de configuration bloquantes (une entrée
 * par problème, sans jamais inclure la valeur d'une variable) : secrets et
 * base en production, stockage de fichiers dans tous les environnements.
 * Liste vide si la configuration est conforme.
 */
export function listConfigIssues(config: Record<string, unknown>): string[] {
  return [...listProductionIssues(config), ...listerAnomaliesConfigStockage(config)];
}

function listProductionIssues(config: Record<string, unknown>): string[] {
  if (config.NODE_ENV !== 'production') {
    return [];
  }

  const issues: string[] = [];

  for (const key of JWT_SECRET_KEYS) {
    const value = readString(config, key);
    if (value === '') {
      issues.push(`${key} : absent ou vide`);
    } else if (value.toUpperCase().startsWith(PLACEHOLDER_PREFIX)) {
      issues.push(`${key} : valeur d'exemple non remplacée`);
    } else if (value.length < MIN_SECRET_LENGTH) {
      issues.push(
        `${key} : trop court (minimum ${MIN_SECRET_LENGTH} caractères)`,
      );
    }
  }

  const secret = readString(config, 'JWT_SECRET');
  if (secret !== '' && secret === readString(config, 'JWT_REFRESH_SECRET')) {
    issues.push(
      'JWT_SECRET et JWT_REFRESH_SECRET : valeurs identiques (deux secrets distincts requis)',
    );
  }

  if (readString(config, 'DATABASE_URL') === '') {
    issues.push('DATABASE_URL : absent ou vide');
  }

  return issues;
}

/**
 * Fonction `validate` de `ConfigModule.forRoot` : lève une erreur (ce qui
 * interrompt le démarrage) si la configuration n'est pas conforme ; sinon
 * renvoie la configuration inchangée.
 */
export function validateEnv(
  config: Record<string, unknown>,
): Record<string, unknown> {
  const issues = listConfigIssues(config);
  if (issues.length > 0) {
    throw new Error(
      [
        'Démarrage refusé : configuration non conforme.',
        ...issues.map((issue) => `  - ${issue}`),
        "Générer chaque secret avec : node -e \"console.log(require('crypto').randomBytes(64).toString('hex'))\"",
      ].join('\n'),
    );
  }
  return config;
}
