/**
 * Diffusions ciblées (chantier B-07).
 *
 * Source : entretiens (Groupe 5B § 5.3, Secrétariat central) — notifications
 * « ciblées par service ou par activité » avec accusé de prise de
 * connaissance, à la place de la transmission physique des actes.
 *
 * HYPOTHÈSES DE PREMIÈRE VERSION, surchargeables sans modifier le code :
 * - `DIFFUSION_ROLES_EMETTEURS` : rôles qui diffusent à n'importe quelle
 *   cible (défaut : ADMIN, DIRECTEUR_GENERAL, DGA_ETUDES,
 *   SECRETARIAT_CENTRAL, SCOLARITE). Les rôles à périmètre (B-03 :
 *   CHEF_DEPARTEMENT, CHEF_SECTION, SECRETAIRE_DEPARTEMENT) diffusent en plus,
 *   mais seulement à un département ou une section de leur périmètre ;
 * - `DIFFUSION_DESTINATAIRES_MAX` : plafond de destinataires d'une diffusion
 *   (défaut 5000, de 1 à 50000), garde-fou contre un envoi massif par erreur.
 *
 * Même organisation que les autres configurations : `lireConfigDiffusions`
 * (`config/configuration.ts`), `listerAnomaliesConfigDiffusions`
 * (`config/env.validation.ts`), sans jamais citer une valeur.
 */

export interface ConfigDiffusions {
  /** Rôles qui diffusent sans restriction de cible ; jamais vide. */
  rolesEmetteurs: string[];
  /** Nombre maximal de destinataires d'une diffusion. */
  destinatairesMax: number;
}

export const CONFIG_DIFFUSIONS = Symbol('CONFIG_DIFFUSIONS');

export const ROLES_EMETTEURS_DEFAUT: readonly string[] = Object.freeze([
  'ADMIN',
  'DIRECTEUR_GENERAL',
  'DGA_ETUDES',
  'SECRETARIAT_CENTRAL',
  'SCOLARITE',
]);
export const DESTINATAIRES_MAX_DEFAUT = 5000;

export const VARIABLE_ROLES_EMETTEURS = 'DIFFUSION_ROLES_EMETTEURS';
export const VARIABLE_DESTINATAIRES_MAX = 'DIFFUSION_DESTINATAIRES_MAX';

const FORME_ROLE = /^[A-Z][A-Z0-9_]*$/;
const MAX_MIN = 1;
const MAX_MAX = 50_000;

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

function plafond(valeur: string): number | null {
  if (!/^\d+$/.test(valeur)) return null;
  const n = Number(valeur);
  return n >= MAX_MIN && n <= MAX_MAX ? n : null;
}

export function lireConfigDiffusions(env: Record<string, unknown>): ConfigDiffusions {
  const roles = lire(env, VARIABLE_ROLES_EMETTEURS);
  const listeRoles = roles !== null ? decouper(roles) : [];
  const max = lire(env, VARIABLE_DESTINATAIRES_MAX);
  return {
    rolesEmetteurs: listeRoles.length > 0 ? listeRoles : [...ROLES_EMETTEURS_DEFAUT],
    destinatairesMax: (max ? plafond(max) : null) ?? DESTINATAIRES_MAX_DEFAUT,
  };
}

/** Anomalies bloquantes, une par variable fautive (vide comprise), sans sa valeur. */
export function listerAnomaliesConfigDiffusions(env: Record<string, unknown>): string[] {
  const anomalies: string[] = [];
  const roles = lire(env, VARIABLE_ROLES_EMETTEURS);
  if (roles !== null) {
    const liste = decouper(roles);
    if (liste.length === 0) {
      anomalies.push(
        `${VARIABLE_ROLES_EMETTEURS} : au moins un rôle attendu (liste séparée par des virgules)`,
      );
    } else if (liste.some((role) => !FORME_ROLE.test(role))) {
      anomalies.push(
        `${VARIABLE_ROLES_EMETTEURS} : nom de rôle invalide (majuscules, chiffres et « _ » uniquement)`,
      );
    }
  }
  const max = lire(env, VARIABLE_DESTINATAIRES_MAX);
  if (max !== null && plafond(max) === null) {
    anomalies.push(`${VARIABLE_DESTINATAIRES_MAX} : nombre entier attendu, entre ${MAX_MIN} et ${MAX_MAX}`);
  }
  return anomalies;
}
