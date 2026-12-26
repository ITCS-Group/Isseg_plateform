/**
 * Ordre de recettes et suivi des subventions trimestrielles (chantier F-05).
 *
 * Source : entretien Finances (Groupe 1) — « ordre de recettes et suivi des
 * subventions trimestrielles, dont les versements sont irréguliers ». Le
 * fichier de l'ordre de recettes de la DAF n'a pas encore été reçu (D-08) :
 * qui saisit, qui signe et qui constate le recouvrement ne sont pas sourcés.
 *
 * HYPOTHÈSES DE PREMIÈRE VERSION, surchargeables sans modifier le code (listes
 * de rôles séparées par des virgules) :
 * - `RECETTES_ROLES_SAISIE` (défaut DAF, comme la constitution des
 *   engagements) : création, modification, pièces, émission, annulation ;
 * - `RECETTES_ROLES_SIGNATAIRES` (défaut CONTROLEUR_FINANCIER,
 *   AGENT_COMPTABLE, DIRECTEUR_GENERAL : les trois signataires cités par la
 *   DAF, entretien Groupe 1, § 3.2) : notifiés à l'émission et à l'annulation
 *   d'un ordre émis ;
 * - `RECETTES_ROLES_RECOUVREMENT` (défaut AGENT_COMPTABLE) : constat du
 *   recouvrement ; pièces jointes (avis de crédit) ;
 * - `RECETTES_ROLES_LECTURE` (défaut DAF, CONTROLEUR_FINANCIER,
 *   AGENT_COMPTABLE, DIRECTEUR_GENERAL, ADMIN) : consultation, en plus des
 *   rôles d'action ci-dessus ;
 * - `SUBVENTIONS_ROLES_GESTION` (défaut DAF, AGENT_COMPTABLE) : échéancier
 *   attendu, réceptions constatées et leur annulation, envoi des alertes ;
 * - `SUBVENTIONS_ROLES_ALERTE` (défaut DAF, AGENT_COMPTABLE,
 *   DIRECTEUR_GENERAL) : destinataires des alertes de trimestre échu non reçu ;
 * - `SUBVENTIONS_ALERTE_INTERVALLE_JOURS` (défaut 7, de 1 à 90) : intervalle
 *   minimal entre deux alertes d'un même trimestre.
 *
 * Même organisation que les autres configurations : `lireConfigRecettes`
 * (`config/configuration.ts`), `listerAnomaliesConfigRecettes`
 * (`config/env.validation.ts`), sans jamais citer une valeur.
 */

export interface ConfigRecettes {
  rolesSaisie: string[];
  rolesSignataires: string[];
  rolesRecouvrement: string[];
  rolesLecture: string[];
  rolesSubventions: string[];
  rolesAlerte: string[];
  alerteIntervalleJours: number;
}

export const CONFIG_RECETTES = Symbol('CONFIG_RECETTES');

type ListeRoles = Exclude<keyof ConfigRecettes, 'alerteIntervalleJours'>;

const VARIABLES: Record<ListeRoles, string> = {
  rolesSaisie: 'RECETTES_ROLES_SAISIE',
  rolesSignataires: 'RECETTES_ROLES_SIGNATAIRES',
  rolesRecouvrement: 'RECETTES_ROLES_RECOUVREMENT',
  rolesLecture: 'RECETTES_ROLES_LECTURE',
  rolesSubventions: 'SUBVENTIONS_ROLES_GESTION',
  rolesAlerte: 'SUBVENTIONS_ROLES_ALERTE',
};

export const DEFAUTS_RECETTES: Readonly<Record<ListeRoles, readonly string[]>> = Object.freeze({
  rolesSaisie: ['DAF'],
  rolesSignataires: ['CONTROLEUR_FINANCIER', 'AGENT_COMPTABLE', 'DIRECTEUR_GENERAL'],
  rolesRecouvrement: ['AGENT_COMPTABLE'],
  rolesLecture: ['DAF', 'CONTROLEUR_FINANCIER', 'AGENT_COMPTABLE', 'DIRECTEUR_GENERAL', 'ADMIN'],
  rolesSubventions: ['DAF', 'AGENT_COMPTABLE'],
  rolesAlerte: ['DAF', 'AGENT_COMPTABLE', 'DIRECTEUR_GENERAL'],
});

export const ALERTE_INTERVALLE_DEFAUT = 7;
const VARIABLE_INTERVALLE = 'SUBVENTIONS_ALERTE_INTERVALLE_JOURS';
const INTERVALLE_MIN = 1;
const INTERVALLE_MAX = 90;
const FORME_ROLE = /^[A-Z][A-Z0-9_]*$/;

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

function entier(valeur: string): number | null {
  if (!/^\d+$/.test(valeur)) return null;
  const n = Number(valeur);
  return n >= INTERVALLE_MIN && n <= INTERVALLE_MAX ? n : null;
}

export function lireConfigRecettes(env: Record<string, unknown>): ConfigRecettes {
  const liste = (champ: ListeRoles): string[] => {
    const valeur = lire(env, VARIABLES[champ]);
    const roles = valeur !== null ? decouper(valeur) : [];
    return roles.length > 0 ? roles : [...DEFAUTS_RECETTES[champ]];
  };
  const intervalle = lire(env, VARIABLE_INTERVALLE);
  return {
    rolesSaisie: liste('rolesSaisie'),
    rolesSignataires: liste('rolesSignataires'),
    rolesRecouvrement: liste('rolesRecouvrement'),
    rolesLecture: liste('rolesLecture'),
    rolesSubventions: liste('rolesSubventions'),
    rolesAlerte: liste('rolesAlerte'),
    alerteIntervalleJours: (intervalle !== null ? entier(intervalle) : null) ?? ALERTE_INTERVALLE_DEFAUT,
  };
}

/** Anomalies bloquantes, une par variable fautive (vide comprise), sans sa valeur. */
export function listerAnomaliesConfigRecettes(env: Record<string, unknown>): string[] {
  const anomalies: string[] = [];
  for (const variable of Object.values(VARIABLES)) {
    const valeur = lire(env, variable);
    if (valeur === null) continue;
    const roles = decouper(valeur);
    if (roles.length === 0) {
      anomalies.push(`${variable} : au moins un rôle attendu (liste séparée par des virgules)`);
    } else if (roles.some((role) => !FORME_ROLE.test(role))) {
      anomalies.push(`${variable} : nom de rôle invalide (majuscules, chiffres et « _ » uniquement)`);
    }
  }
  const intervalle = lire(env, VARIABLE_INTERVALLE);
  if (intervalle !== null && entier(intervalle) === null) {
    anomalies.push(
      `${VARIABLE_INTERVALLE} : nombre entier attendu, entre ${INTERVALLE_MIN} et ${INTERVALLE_MAX}`,
    );
  }
  return anomalies;
}
