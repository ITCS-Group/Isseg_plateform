/**
 * Règle de régularité et preuve de paiement Parcoursup (chantier S-01b).
 *
 * Sources :
 * - frais d'inscription et de réinscription payés exclusivement sur
 *   parcoursupguinee.org ; la Scolarité vérifie le reçu lors de la
 *   validation physique (notes n° 24/016 et n° 24/017 du 12/10/2024 ;
 *   entretien Groupe 4, 05/08/2026 ; REGLES § 6.2) ;
 * - régularité = « frais payés, aucun blocage administratif » (CLAUDE.md).
 *
 * HYPOTHÈSES DE PREMIÈRE VERSION, chacune débrayable sans modifier le code :
 * - `SCOLARITE_INSCRIPTION_PREUVE_PAIEMENT_OBLIGATOIRE` (défaut `true`) :
 *   un dossier ne passe à `INSCRIT` qu'avec une preuve de paiement en
 *   vigueur ;
 * - `SCOLARITE_REGULARITE_PREUVE_PAIEMENT` (défaut `true`) : un étudiant
 *   n'est régulier que si le dossier de l'année de son inscription active
 *   porte une preuve en vigueur ;
 * - `SCOLARITE_REGULARITE_ABANDON_BLOQUANT` (défaut `true`) : un abandon
 *   constaté sur cette année, sans reprise accordée, rend irrégulier ;
 * - `SCOLARITE_DOSSIER_PIECES_OBLIGATOIRES` (défaut `true`, chantier S-03) :
 *   un dossier ne passe à `SOUMIS` ni à `INSCRIT` tant qu'une pièce
 *   obligatoire du référentiel (`PieceRequise`) n'est pas constatée ;
 * - `SCOLARITE_REGULARITE_CONGE_BLOQUANT` (défaut `true`) : un congé
 *   académique accordé qui couvre la date du jour rend irrégulier (S-06,
 *   « ni abandon ni congé en cours », plan backend § 3).
 *
 * Même organisation que les autres configurations : `lireConfigRegularite`
 * construit la configuration (`config/configuration.ts`),
 * `listerAnomaliesConfigRegularite` refuse au démarrage une valeur mal
 * saisie (`config/env.validation.ts`), sans jamais citer la valeur.
 */

export interface ConfigRegularite {
  /** Preuve de paiement en vigueur exigée pour la transition vers `INSCRIT`. */
  inscriptionExigePreuvePaiement: boolean;
  /** Preuve de paiement en vigueur exigée pour être régulier. */
  regulariteExigePreuvePaiement: boolean;
  /** Abandon sans reprise accordée bloquant pour la régularité. */
  regulariteBloqueeParAbandon: boolean;
  /** Pièces obligatoires constatées exigées pour `SOUMIS` et `INSCRIT` (S-03). */
  dossierExigePiecesCompletes: boolean;
  /** Congé académique accordé en cours bloquant pour la régularité (S-06). */
  regulariteBloqueeParConge: boolean;
}

/** Jeton d'injection de la configuration (fournie par `ConfigService`). */
export const CONFIG_REGULARITE = Symbol('CONFIG_REGULARITE');

const VARIABLES = {
  inscriptionExigePreuvePaiement: 'SCOLARITE_INSCRIPTION_PREUVE_PAIEMENT_OBLIGATOIRE',
  regulariteExigePreuvePaiement: 'SCOLARITE_REGULARITE_PREUVE_PAIEMENT',
  regulariteBloqueeParAbandon: 'SCOLARITE_REGULARITE_ABANDON_BLOQUANT',
  dossierExigePiecesCompletes: 'SCOLARITE_DOSSIER_PIECES_OBLIGATOIRES',
  regulariteBloqueeParConge: 'SCOLARITE_REGULARITE_CONGE_BLOQUANT',
} as const satisfies Record<keyof ConfigRegularite, string>;

const VRAI = ['true', '1', 'oui'];
const FAUX = ['false', '0', 'non'];

function lire(env: Record<string, unknown>, variable: string): string {
  const valeur = env[variable];
  return typeof valeur === 'string' ? valeur.trim().toLowerCase() : '';
}

/** Valeur absente ou vide : `true` (défaut) ; seule une valeur fausse explicite désactive. */
function booleen(env: Record<string, unknown>, variable: string): boolean {
  return !FAUX.includes(lire(env, variable));
}

export function lireConfigRegularite(env: Record<string, unknown>): ConfigRegularite {
  return {
    inscriptionExigePreuvePaiement: booleen(env, VARIABLES.inscriptionExigePreuvePaiement),
    regulariteExigePreuvePaiement: booleen(env, VARIABLES.regulariteExigePreuvePaiement),
    regulariteBloqueeParAbandon: booleen(env, VARIABLES.regulariteBloqueeParAbandon),
    dossierExigePiecesCompletes: booleen(env, VARIABLES.dossierExigePiecesCompletes),
    regulariteBloqueeParConge: booleen(env, VARIABLES.regulariteBloqueeParConge),
  };
}

/** Une anomalie par variable présente qui n'est ni vraie ni fausse. */
export function listerAnomaliesConfigRegularite(env: Record<string, unknown>): string[] {
  return Object.values(VARIABLES)
    .filter((variable) => {
      const valeur = lire(env, variable);
      return valeur !== '' && !VRAI.includes(valeur) && !FAUX.includes(valeur);
    })
    .map((variable) => `${variable} : valeur attendue true ou false`);
}
