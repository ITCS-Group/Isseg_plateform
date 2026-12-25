import { TypePublication } from '@prisma/client';

/**
 * Éditions universitaires (chantier E-01).
 *
 * Source : entretien Groupe 5a (Éditions) — comité de lecture sous l'autorité
 * de la DGA Recherche, ISBN attribué par le service lui-même, revues Pesso
 * (interne) et Faisceau (nationale), archivage avec un code automatique ou
 * saisi, copie déposée à la Bibliothèque.
 *
 * HYPOTHÈSES DE PREMIÈRE VERSION, surchargeables sans modifier le code :
 * - `EDITIONS_ROLES_GESTION` : enregistre, suit et publie ;
 * - `EDITIONS_ROLES_DECISION` : enregistre la décision du comité. Le rôle de
 *   la DGA Recherche n'existe pas encore : le service saisit la décision ;
 * - `EDITIONS_ROLES_LECTURE` : consulte tout, en plus des deux précédents ;
 * - `EDITIONS_REVUES` : revues de l'établissement ;
 * - `EDITIONS_AVIS_MINIMUM` : avis exigés avant une décision (0 à 10) ;
 * - `EDITIONS_TYPES_ISBN_OBLIGATOIRE` : types publiés seulement avec un ISBN.
 */
export interface ConfigEditions {
  rolesGestion: string[];
  rolesDecision: string[];
  rolesLecture: string[];
  revues: string[];
  avisMinimum: number;
  typesIsbnObligatoire: TypePublication[];
}

export const CONFIG_EDITIONS = Symbol('CONFIG_EDITIONS');

const ROLES = {
  rolesGestion: { variable: 'EDITIONS_ROLES_GESTION', defaut: ['RESPONSABLE_PUBLICATIONS'] },
  rolesDecision: { variable: 'EDITIONS_ROLES_DECISION', defaut: ['RESPONSABLE_PUBLICATIONS'] },
  rolesLecture: {
    variable: 'EDITIONS_ROLES_LECTURE',
    defaut: ['DIRECTEUR_INNOVATION', 'DIRECTEUR_GENERAL'],
  },
} as const;

const VARIABLE_REVUES = 'EDITIONS_REVUES';
const VARIABLE_AVIS = 'EDITIONS_AVIS_MINIMUM';
const VARIABLE_ISBN = 'EDITIONS_TYPES_ISBN_OBLIGATOIRE';
const REVUES_DEFAUT = ['Pesso', 'Faisceau'];
const TYPES = Object.values(TypePublication) as string[];
const FORME_ROLE = /^[A-Z][A-Z0-9_]*$/;
const FORME_AVIS = /^(\d|10)$/;

function lire(env: Record<string, unknown>, cle: string): string | null {
  const valeur = env[cle];
  if (typeof valeur === 'number') return String(valeur);
  return typeof valeur === 'string' ? valeur.trim() : null;
}

function decouper(valeur: string): string[] {
  const elements = valeur.split(',').map((element) => element.trim());
  return [...new Set(elements.filter(Boolean))];
}

export function lireConfigEditions(env: Record<string, unknown>): ConfigEditions {
  const liste = (variable: string, defaut: readonly string[]): string[] => {
    const elements = decouper(lire(env, variable) ?? '');
    return elements.length > 0 ? elements : [...defaut];
  };
  const avis = lire(env, VARIABLE_AVIS);
  return {
    rolesGestion: liste(ROLES.rolesGestion.variable, ROLES.rolesGestion.defaut),
    rolesDecision: liste(ROLES.rolesDecision.variable, ROLES.rolesDecision.defaut),
    rolesLecture: liste(ROLES.rolesLecture.variable, ROLES.rolesLecture.defaut),
    revues: liste(VARIABLE_REVUES, REVUES_DEFAUT),
    avisMinimum: avis !== null && FORME_AVIS.test(avis) ? Number(avis) : 1,
    typesIsbnObligatoire: liste(VARIABLE_ISBN, [TypePublication.OUVRAGE]).filter(
      (type): type is TypePublication => TYPES.includes(type),
    ),
  };
}

/** Anomalies bloquantes, une par variable fautive (vide comprise), sans sa valeur. */
export function listerAnomaliesConfigEditions(env: Record<string, unknown>): string[] {
  const anomalies: string[] = [];
  const controler = (variable: string, valide: (e: string) => boolean, attendu: string) => {
    const valeur = lire(env, variable);
    if (valeur === null) return;
    const elements = decouper(valeur);
    if (elements.length === 0 || !elements.every(valide)) anomalies.push(`${variable} : ${attendu}`);
  };
  for (const { variable } of Object.values(ROLES)) {
    controler(variable, (r) => FORME_ROLE.test(r), 'liste de rôles attendue (majuscules, chiffres et « _ »)');
  }
  controler(VARIABLE_REVUES, (r) => r.length <= 100, 'liste de noms de revues attendue (100 caractères au plus)');
  controler(VARIABLE_ISBN, (t) => TYPES.includes(t), `types attendus parmi ${TYPES.join(', ')}`);
  const avis = lire(env, VARIABLE_AVIS);
  if (avis !== null && !FORME_AVIS.test(avis)) {
    anomalies.push(`${VARIABLE_AVIS} : nombre entier de 0 à 10 attendu`);
  }
  return anomalies;
}
