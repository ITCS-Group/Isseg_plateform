/**
 * Authentification des diplômes (chantier S-08).
 *
 * Source : analyse des entretiens (§ 4.2, domaines absents du plan) —
 * « authentification des diplômes, avec 4 catégories (authentique, faux,
 * falsifié, dénaturé) ». Les rôles ne sont pas sourcés : HYPOTHÈSES DE
 * PREMIÈRE VERSION, surchargeables sans modifier le code :
 * - `AUTHENTIFICATION_DIPLOMES_ROLES_INSTRUCTION` : rôles qui enregistrent les
 *   demandes, comparent et concluent (défaut : SCOLARITE) ;
 * - `AUTHENTIFICATION_DIPLOMES_ROLES_LECTURE` : rôles qui consultent les
 *   demandes et leurs résultats (défaut : SCOLARITE, DIRECTEUR_GENERAL).
 *
 * Même organisation que les autres configurations :
 * `lireConfigAuthentificationDiplomes` (`config/configuration.ts`),
 * `listerAnomaliesConfigAuthentificationDiplomes`
 * (`config/env.validation.ts`), sans jamais citer une valeur.
 */
export interface ConfigAuthentificationDiplomes {
  rolesInstruction: string[];
  rolesLecture: string[];
}

export const CONFIG_AUTHENTIFICATION_DIPLOMES = Symbol('CONFIG_AUTHENTIFICATION_DIPLOMES');

const VARIABLES = {
  rolesInstruction: 'AUTHENTIFICATION_DIPLOMES_ROLES_INSTRUCTION',
  rolesLecture: 'AUTHENTIFICATION_DIPLOMES_ROLES_LECTURE',
} as const satisfies Record<keyof ConfigAuthentificationDiplomes, string>;

type Champ = keyof ConfigAuthentificationDiplomes;

export const DEFAUTS_AUTHENTIFICATION_DIPLOMES: Readonly<Record<Champ, readonly string[]>> = Object.freeze({
  rolesInstruction: Object.freeze(['SCOLARITE']),
  rolesLecture: Object.freeze(['SCOLARITE', 'DIRECTEUR_GENERAL']),
});

const FORME_CODE = /^[A-Z][A-Z0-9_]*$/;

/** Codes lus ; `null` si la variable est absente. */
function codes(env: Record<string, unknown>, champ: Champ): string[] | null {
  const valeur = env[VARIABLES[champ]];
  if (typeof valeur !== 'string') return null;
  return [
    ...new Set(
      valeur
        .split(',')
        .map((code) => code.trim())
        .filter(Boolean),
    ),
  ];
}

export function lireConfigAuthentificationDiplomes(
  env: Record<string, unknown>,
): ConfigAuthentificationDiplomes {
  const roles = (champ: Champ): string[] => {
    const lus = codes(env, champ);
    return lus && lus.length > 0 && lus.every((code) => FORME_CODE.test(code))
      ? lus
      : [...DEFAUTS_AUTHENTIFICATION_DIPLOMES[champ]];
  };
  return { rolesInstruction: roles('rolesInstruction'), rolesLecture: roles('rolesLecture') };
}

/** Anomalies bloquantes, une par variable fautive (vide comprise), sans sa valeur. */
export function listerAnomaliesConfigAuthentificationDiplomes(env: Record<string, unknown>): string[] {
  const anomalies: string[] = [];
  for (const champ of ['rolesInstruction', 'rolesLecture'] as const) {
    const lus = codes(env, champ);
    if (lus === null) continue;
    if (lus.length === 0) {
      anomalies.push(`${VARIABLES[champ]} : au moins un rôle attendu (liste séparée par des virgules)`);
    } else if (lus.some((code) => !FORME_CODE.test(code))) {
      anomalies.push(`${VARIABLES[champ]} : code invalide (majuscules, chiffres et « _ » uniquement)`);
    }
  }
  return anomalies;
}
