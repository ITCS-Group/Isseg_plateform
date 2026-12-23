/**
 * Période de réclamation sur les notes publiées (chantier N-05).
 *
 * Source : REGLES_IMPLEMENTATION § 6.1 — « Après publication, une période de
 * réclamation bornée (durée configurable) est ouverte […]. Les résultats ne
 * sont clôturés qu'à la fin de cette période. » Aucune source ne fixe la
 * durée.
 *
 * HYPOTHÈSE DE PREMIÈRE VERSION : 15 jours calendaires à compter de la
 * publication du lot (`LotNotes.publieLe`), surchargeable sans modifier le
 * code par `NOTES_RECLAMATION_DUREE_JOURS` (entier de 1 à 90). L'échéance est
 * calculée à la lecture (publication + durée) : modifier la variable déplace
 * aussi l'échéance des lots déjà publiés.
 *
 * Même organisation que `circuit-notes.config.ts` : `lireConfigReclamationsNotes`
 * construit la configuration (`config/configuration.ts`),
 * `listerAnomaliesConfigReclamationsNotes` refuse au démarrage une valeur mal
 * saisie (`config/env.validation.ts`), sans jamais citer la valeur.
 */

export interface ConfigReclamationsNotes {
  /** Durée de la période de réclamation, en jours calendaires. */
  dureeJours: number;
}

export const VARIABLE_DUREE_RECLAMATION = 'NOTES_RECLAMATION_DUREE_JOURS';
export const DUREE_RECLAMATION_DEFAUT_JOURS = 15;
const DUREE_MIN = 1;
const DUREE_MAX = 90;
const JOUR_MS = 24 * 60 * 60 * 1000;

function lire(env: Record<string, unknown>): string | null {
  const valeur = env[VARIABLE_DUREE_RECLAMATION];
  return typeof valeur === 'string' && valeur.trim() !== '' ? valeur.trim() : null;
}

function duree(valeur: string): number | null {
  if (!/^\d+$/.test(valeur)) return null;
  const jours = Number(valeur);
  return jours >= DUREE_MIN && jours <= DUREE_MAX ? jours : null;
}

export function lireConfigReclamationsNotes(env: Record<string, unknown>): ConfigReclamationsNotes {
  const valeur = lire(env);
  return { dureeJours: (valeur ? duree(valeur) : null) ?? DUREE_RECLAMATION_DEFAUT_JOURS };
}

/**
 * Anomalie bloquante si la variable est présente mais n'est pas un entier de
 * 1 à 90 (absente ou vide : valeur par défaut).
 */
export function listerAnomaliesConfigReclamationsNotes(env: Record<string, unknown>): string[] {
  const valeur = lire(env);
  if (valeur === null || duree(valeur) !== null) return [];
  return [`${VARIABLE_DUREE_RECLAMATION} : nombre entier de jours attendu, entre ${DUREE_MIN} et ${DUREE_MAX}`];
}

/** Échéance de la période de réclamation d'un lot publié le `publieLe`. */
export function echeanceReclamation(publieLe: Date, config: ConfigReclamationsNotes): Date {
  return new Date(publieLe.getTime() + config.dureeJours * JOUR_MS);
}
