/**
 * Lecture des variables d'environnement du worker, commune aux fichiers de
 * configuration (`email.config.ts`, `moodle-sync.config.ts`).
 *
 * Chaque fonction ajoute un problème à la liste fournie quand la valeur est
 * invalide, en nommant la variable mais jamais sa valeur, puis renvoie la
 * valeur par défaut : l'appelant peut ainsi lister tous les problèmes d'un
 * coup avant de refuser le démarrage.
 */

/** Valeur « trimée », ou `undefined` si la variable est absente ou vide. */
export function lire(env: NodeJS.ProcessEnv, nom: string): string | undefined {
  const valeur = env[nom]?.trim();
  return valeur ? valeur : undefined;
}

export function lireBooleen(
  env: NodeJS.ProcessEnv,
  nom: string,
  defaut: boolean,
  problemes: string[],
): boolean {
  const valeur = lire(env, nom);
  if (valeur === undefined) return defaut;
  const normalisee = valeur.toLowerCase();
  if (normalisee === 'true') return true;
  if (normalisee === 'false') return false;
  problemes.push(`${nom} doit valoir true ou false`);
  return defaut;
}

export function lireEntier(
  env: NodeJS.ProcessEnv,
  nom: string,
  defaut: number,
  min: number,
  max: number,
  problemes: string[],
): number {
  const valeur = lire(env, nom);
  if (valeur === undefined) return defaut;
  const nombre = /^\d+$/.test(valeur) ? Number(valeur) : Number.NaN;
  if (!Number.isSafeInteger(nombre) || nombre < min || nombre > max) {
    problemes.push(`${nom} doit être un entier entre ${min} et ${max}`);
    return defaut;
  }
  return nombre;
}
