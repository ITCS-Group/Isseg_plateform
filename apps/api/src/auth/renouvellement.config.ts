/**
 * Délai de reprise d'un renouvellement de session dont la réponse s'est perdue
 * (`JWT_REFRESH_REPRISE_S`, 60 s par défaut, 0 : aucune reprise). Voir
 * `AuthService.refresh`.
 */
const CLE = 'JWT_REFRESH_REPRISE_S';
export const REPRISE_DEFAUT_S = 60;
const REPRISE_MAX_S = 300;

function lire(env: Record<string, unknown>): string {
  const valeur = env[CLE];
  return typeof valeur === 'string' ? valeur.trim() : '';
}

const valide = (valeur: string): boolean => /^\d+$/.test(valeur) && Number(valeur) <= REPRISE_MAX_S;

export function lireDelaiReprise(env: Record<string, unknown>): number {
  const valeur = lire(env);
  return valide(valeur) ? Number(valeur) : REPRISE_DEFAUT_S;
}

export function listerAnomaliesDelaiReprise(env: Record<string, unknown>): string[] {
  const valeur = lire(env);
  return valeur === '' || valide(valeur) ? [] : [`${CLE} : entier attendu entre 0 et ${REPRISE_MAX_S}`];
}
