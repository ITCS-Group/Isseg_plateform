/**
 * Limites de la messagerie interne (audit du 25/12/2026, P1.4).
 *
 * Ouverte à tout compte, elle ne doit pas servir de canal de diffusion : pour
 * écrire à un rôle, un département ou une section, voir `/diffusions`, réservé
 * aux émetteurs habilités.
 *
 * HYPOTHÈSES DE PREMIÈRE VERSION, surchargeables sans modifier le code. Aucune
 * source institutionnelle ne fixe ces valeurs.
 */
const LIMITES = {
  /** Destinataires d'un message. */
  destinatairesMax: { cle: 'MESSAGERIE_DESTINATAIRES_MAX', defaut: 50, max: 1_000 },
  /** Destinataires atteints par un même expéditeur sur une heure glissante. */
  destinatairesParHeure: { cle: 'MESSAGERIE_DESTINATAIRES_PAR_HEURE', defaut: 200, max: 100_000 },
  /** Longueur du message, en caractères. */
  contenuMax: { cle: 'MESSAGERIE_CONTENU_MAX', defaut: 5_000, max: 20_000 },
  /** Pièces jointes à un message ; taille et types : voir STORAGE_*. */
  piecesMax: { cle: 'MESSAGERIE_PIECES_MAX', defaut: 5, max: 20 },
} as const;

/** Plafonds absolus, contrôlés par le DTO quelle que soit la configuration. */
export const DESTINATAIRES_PLAFOND = LIMITES.destinatairesMax.max;
export const CONTENU_PLAFOND = LIMITES.contenuMax.max;
export const PIECES_PLAFOND = LIMITES.piecesMax.max;

export type ConfigMessagerie = { [K in keyof typeof LIMITES]: number };

export const CONFIG_MESSAGERIE = Symbol('CONFIG_MESSAGERIE');

function lire(env: Record<string, unknown>, cle: string): string {
  const valeur = env[cle];
  return typeof valeur === 'string' ? valeur.trim() : '';
}

function entier(valeur: string, max: number): number | null {
  if (!/^\d+$/.test(valeur)) return null;
  const nombre = Number(valeur);
  return nombre >= 1 && nombre <= max ? nombre : null;
}

export function lireConfigMessagerie(env: Record<string, unknown>): ConfigMessagerie {
  return Object.fromEntries(
    Object.entries(LIMITES).map(([nom, l]) => [nom, entier(lire(env, l.cle), l.max) ?? l.defaut]),
  ) as ConfigMessagerie;
}

/** Anomalies bloquantes, une entrée par variable fautive, sans sa valeur. */
export function listerAnomaliesConfigMessagerie(env: Record<string, unknown>): string[] {
  return Object.values(LIMITES)
    .filter((l) => lire(env, l.cle) !== '' && entier(lire(env, l.cle), l.max) === null)
    .map((l) => `${l.cle} : entier attendu entre 1 et ${l.max}`);
}
