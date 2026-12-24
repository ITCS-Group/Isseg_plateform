/**
 * Projets d'actes du Secrétariat central (chantier C-03).
 *
 * Source : entretien Groupe 5B (Secrétariat central) — « le service rédige
 * des projets d'actes, qui sont signés par l'autorité hiérarchique » ; les
 * actes de la DG sont numérotés au registre des actes (C-01).
 *
 * HYPOTHÈSES DE PREMIÈRE VERSION, surchargeables sans modifier le code (listes
 * de rôles séparées par des virgules) :
 * - `PROJETS_ACTES_ROLES_REDACTION` (défaut SECRETARIAT_CENTRAL) : modèles,
 *   rédaction, révisions, soumission et abandon des projets ;
 * - `PROJETS_ACTES_ROLES_SIGNATURE` (défaut DIRECTEUR_GENERAL) : signature
 *   (qui numérote l'acte) ou renvoi motivé. ADMIN ne figure dans aucune liste.
 *
 * Même organisation que les autres configurations : `lireConfigProjetsActes`
 * (`config/configuration.ts`), `listerAnomaliesConfigProjetsActes`
 * (`config/env.validation.ts`), sans jamais citer une valeur.
 */

export interface ConfigProjetsActes {
  rolesRedaction: string[];
  rolesSignature: string[];
}

export const CONFIG_PROJETS_ACTES = Symbol('CONFIG_PROJETS_ACTES');

const VARIABLES: Record<keyof ConfigProjetsActes, string> = {
  rolesRedaction: 'PROJETS_ACTES_ROLES_REDACTION',
  rolesSignature: 'PROJETS_ACTES_ROLES_SIGNATURE',
};

export const DEFAUTS_PROJETS_ACTES: Readonly<Record<keyof ConfigProjetsActes, readonly string[]>> =
  Object.freeze({
    rolesRedaction: ['SECRETARIAT_CENTRAL'],
    rolesSignature: ['DIRECTEUR_GENERAL'],
  });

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

export function lireConfigProjetsActes(env: Record<string, unknown>): ConfigProjetsActes {
  const liste = (champ: keyof ConfigProjetsActes): string[] => {
    const valeur = lire(env, VARIABLES[champ]);
    const roles = valeur !== null ? decouper(valeur) : [];
    return roles.length > 0 ? roles : [...DEFAUTS_PROJETS_ACTES[champ]];
  };
  return { rolesRedaction: liste('rolesRedaction'), rolesSignature: liste('rolesSignature') };
}

/** Anomalies bloquantes, une par variable fautive (vide comprise), sans sa valeur. */
export function listerAnomaliesConfigProjetsActes(env: Record<string, unknown>): string[] {
  const anomalies: string[] = [];
  for (const variable of Object.values(VARIABLES)) {
    const valeur = lire(env, variable);
    if (valeur === null) continue;
    const roles = decouper(valeur);
    if (roles.length === 0) {
      anomalies.push(`${variable} : au moins un rôle attendu (liste séparée par des virgules)`);
    } else if (roles.some((role) => !FORME_ROLE.test(role))) {
      anomalies.push(`${variable} : rôle invalide (majuscules, chiffres et « _ » uniquement)`);
    }
  }
  return anomalies;
}
