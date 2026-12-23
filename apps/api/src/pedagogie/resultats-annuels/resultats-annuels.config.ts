/**
 * Configuration du calcul des résultats annuels (chantier N-07).
 *
 * Une seule valeur ici : le nombre de crédits à acquérir pour le diplôme,
 * affiché comme objectif de progression. Valeur sourcée : 129 crédits
 * (entretien Groupe 3, chefs de département, 05/08/2026 — voir
 * `docs/ANALYSE_ENTRETIENS.md` § 4.1), surchargeable par
 * `RESULTATS_CREDITS_OBJECTIF_DIPLOME` sans modification du code.
 *
 * Les règles de calcul elles-mêmes (pondération, arrondi, seuils, mentions,
 * rattrapage) ne sont PAS ici : aucune n'est sourcée (décision D-03), elles
 * sont saisies par programme et par année par la DGA Études
 * (`ParametresCalculResultats`).
 *
 * Même modèle que `circuit-notes.config.ts` : `lireConfigResultats` construit
 * la configuration (`config/configuration.ts`), `listerAnomaliesConfigResultats`
 * refuse au démarrage une valeur mal saisie (`config/env.validation.ts`), sans
 * jamais citer la valeur.
 */

export interface ConfigResultats {
  /** Crédits à acquérir pour le diplôme (objectif de progression). */
  creditsObjectifDiplome: number;
}

export const VARIABLE_CREDITS_OBJECTIF = 'RESULTATS_CREDITS_OBJECTIF_DIPLOME';

/** Valeur sourcée (entretien Groupe 3) : 129 crédits. */
export const CREDITS_OBJECTIF_DIPLOME_DEFAUT = 129;

const CREDITS_MAX = 1000;

function lire(env: Record<string, unknown>): string | null {
  const valeur = env[VARIABLE_CREDITS_OBJECTIF];
  return typeof valeur === 'string' ? valeur.trim() : null;
}

function entierValide(valeur: string): boolean {
  if (!/^\d+$/.test(valeur)) return false;
  const nombre = Number(valeur);
  return nombre >= 1 && nombre <= CREDITS_MAX;
}

export function lireConfigResultats(env: Record<string, unknown>): ConfigResultats {
  const valeur = lire(env);
  return {
    creditsObjectifDiplome: valeur && entierValide(valeur) ? Number(valeur) : CREDITS_OBJECTIF_DIPLOME_DEFAUT,
  };
}

/** Anomalies bloquantes : variable présente mais vide ou hors de 1 à 1000. */
export function listerAnomaliesConfigResultats(env: Record<string, unknown>): string[] {
  const valeur = lire(env);
  if (valeur === null || entierValide(valeur)) return [];
  return [`${VARIABLE_CREDITS_OBJECTIF} : entier attendu entre 1 et ${CREDITS_MAX}`];
}
