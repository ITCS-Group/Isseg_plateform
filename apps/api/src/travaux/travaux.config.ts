/**
 * Demandes de travaux — maintenance des bâtiments (chantier MB-01).
 *
 * Source : entretien Groupe 6 (service technique) — signalement par tout
 * membre du personnel (ou par l'accueil pour un appel) → constat → devis →
 * validation de la DAF (ou de son suppléant) → exécution → rapport
 * d'intervention obligatoire → facture, reçu et clôture. Restent à préciser :
 * le seuil de validation par la DAF, l'identité du suppléant, la définition
 * de l'urgence.
 *
 * HYPOTHÈSES DE PREMIÈRE VERSION, surchargeables sans modifier le code :
 * - `TRAVAUX_ROLES_TRAITEMENT` : constat, devis, exécution, rapport, pièces,
 *   clôture (défaut : CHARGE_TRAVAUX) ;
 * - `TRAVAUX_ROLES_VALIDATION` : validation des devis (défaut : DAF). Le
 *   suppléant de la DAF s'ajoute par son rôle quand il sera désigné ;
 * - `TRAVAUX_ROLES_LECTURE` : consultation de toutes les demandes, en plus
 *   des deux listes précédentes (défaut : DIRECTEUR_GENERAL) ;
 * - `TRAVAUX_SEUIL_DISPENSE_VALIDATION` : montant (GNF) en dessous duquel un
 *   devis est validé sans la DAF. Absent par défaut : tous les devis passent
 *   par la DAF (plan § 10) ;
 * - `TRAVAUX_CLOTURE_PIECES_OBLIGATOIRES` : facture et reçu joints exigés
 *   pour clore une demande dont le devis validé n'est pas nul (défaut true).
 *
 * Même organisation que les autres configurations : `lireConfigTravaux`
 * (`config/configuration.ts`), `listerAnomaliesConfigTravaux`
 * (`config/env.validation.ts`), sans jamais citer une valeur.
 */

export interface ConfigTravaux {
  rolesTraitement: string[];
  rolesValidation: string[];
  rolesLecture: string[];
  /** Montant strictement inférieur auquel la validation est dispensée ; null = jamais. */
  seuilDispenseValidation: string | null;
  cloturePiecesObligatoires: boolean;
}

export const CONFIG_TRAVAUX = Symbol('CONFIG_TRAVAUX');

const LISTES = {
  rolesTraitement: { variable: 'TRAVAUX_ROLES_TRAITEMENT', defaut: ['CHARGE_TRAVAUX'] },
  rolesValidation: { variable: 'TRAVAUX_ROLES_VALIDATION', defaut: ['DAF'] },
  rolesLecture: { variable: 'TRAVAUX_ROLES_LECTURE', defaut: ['DIRECTEUR_GENERAL'] },
} as const;

const VARIABLE_SEUIL = 'TRAVAUX_SEUIL_DISPENSE_VALIDATION';
const VARIABLE_PIECES = 'TRAVAUX_CLOTURE_PIECES_OBLIGATOIRES';

const FORME_ROLE = /^[A-Z][A-Z0-9_]*$/;
/** Montant positif, deux décimales au plus (point décimal). */
const FORME_MONTANT = /^\d{1,12}(\.\d{1,2})?$/;

function lire(env: Record<string, unknown>, cle: string): string | null {
  const valeur = env[cle];
  return typeof valeur === 'string' ? valeur.trim() : null;
}

function decouper(valeur: string): string[] {
  return [
    ...new Set(
      valeur
        .split(',')
        .map((role) => role.trim())
        .filter(Boolean),
    ),
  ];
}

export function lireConfigTravaux(env: Record<string, unknown>): ConfigTravaux {
  const liste = (champ: keyof typeof LISTES): string[] => {
    const valeur = lire(env, LISTES[champ].variable);
    const roles = valeur !== null ? decouper(valeur) : [];
    return roles.length > 0 ? roles : [...LISTES[champ].defaut];
  };
  const seuil = lire(env, VARIABLE_SEUIL);
  return {
    rolesTraitement: liste('rolesTraitement'),
    rolesValidation: liste('rolesValidation'),
    rolesLecture: liste('rolesLecture'),
    seuilDispenseValidation: seuil && FORME_MONTANT.test(seuil) && Number(seuil) > 0 ? seuil : null,
    cloturePiecesObligatoires: lire(env, VARIABLE_PIECES)?.toLowerCase() !== 'false',
  };
}

/** Anomalies bloquantes, une par variable fautive (vide comprise), sans sa valeur. */
export function listerAnomaliesConfigTravaux(env: Record<string, unknown>): string[] {
  const anomalies: string[] = [];
  for (const { variable } of Object.values(LISTES)) {
    const valeur = lire(env, variable);
    if (valeur === null) continue;
    const roles = decouper(valeur);
    if (roles.length === 0) {
      anomalies.push(`${variable} : au moins un rôle attendu (liste séparée par des virgules)`);
    } else if (roles.some((role) => !FORME_ROLE.test(role))) {
      anomalies.push(`${variable} : nom de rôle invalide (majuscules, chiffres et « _ » uniquement)`);
    }
  }
  const seuil = lire(env, VARIABLE_SEUIL);
  if (seuil !== null && (!FORME_MONTANT.test(seuil) || Number(seuil) <= 0)) {
    anomalies.push(`${VARIABLE_SEUIL} : montant positif attendu (ex. 500000 ou 500000.50)`);
  }
  const pieces = lire(env, VARIABLE_PIECES);
  if (pieces !== null && !['true', 'false'].includes(pieces.toLowerCase())) {
    anomalies.push(`${VARIABLE_PIECES} : true ou false attendu`);
  }
  return anomalies;
}
