import { EtapeCircuitNotes } from '@prisma/client';

/**
 * Rôles habilités à décider à chaque étape du circuit de validation des notes
 * (chantier N-03).
 *
 * HYPOTHÈSE DE PREMIÈRE VERSION (décision D-02 à prendre par l'ISSEG) : les
 * entretiens et le diagnostic décrivent les niveaux du circuit, pas le rôle
 * qui décide à chacun. Conformément à REGLES_IMPLEMENTATION § 2 règle 1, la
 * répartition est donc une **configuration**, surchargeable sans modifier le
 * code par `CIRCUIT_NOTES_ROLES_<ETAPE>` (liste de rôles séparés par des
 * virgules), par exemple :
 *
 *   CIRCUIT_NOTES_ROLES_COMITE_PROGRAMME=CHEF_SECTION,SECRETAIRE_DEPARTEMENT
 *
 * Valeurs par défaut (plan du backend, N-03) :
 * - SAISIE_ENSEIGNANT : ENSEIGNANT (le titulaire du cours soumet son lot) ;
 * - PRESENTATION_ETUDIANTS : ENSEIGNANT (le titulaire transmet à la section,
 *   N-02b) ;
 * - SECTION et COMITE_PROGRAMME : CHEF_SECTION ;
 * - CONSEIL_DEPARTEMENT : CHEF_DEPARTEMENT ;
 * - COMMISSION_PEDAGOGIQUE : DGA_ETUDES ;
 * - GRAND_CONSEIL : DIRECTEUR_GENERAL.
 *
 * Sur le modèle de `lms-moodle/moodle.config.ts` : `lireConfigCircuitNotes`
 * construit la configuration (appelée par `config/configuration.ts`),
 * `listerAnomaliesConfigCircuitNotes` refuse au démarrage une valeur mal
 * saisie (appelée par `config/env.validation.ts`), dans tous les
 * environnements. Aucun message d'anomalie ne contient la valeur d'une
 * variable.
 */

/** Étapes auxquelles une décision est attendue (toutes sauf l'état final). */
export const ETAPES_DECISIONNELLES = [
  EtapeCircuitNotes.SAISIE_ENSEIGNANT,
  EtapeCircuitNotes.PRESENTATION_ETUDIANTS,
  EtapeCircuitNotes.SECTION,
  EtapeCircuitNotes.COMITE_PROGRAMME,
  EtapeCircuitNotes.CONSEIL_DEPARTEMENT,
  EtapeCircuitNotes.COMMISSION_PEDAGOGIQUE,
  EtapeCircuitNotes.GRAND_CONSEIL,
] as const;

export type EtapeDecisionnelle = (typeof ETAPES_DECISIONNELLES)[number];

export interface ConfigCircuitNotes {
  /** Rôles habilités par étape ; jamais vide. */
  rolesParEtape: Record<EtapeDecisionnelle, string[]>;
  /**
   * Délai de réaction des étudiants à la présentation des notes, en jours
   * (N-02b). HYPOTHÈSE DE PREMIÈRE VERSION : la source (entretien Groupe 3,
   * REGLES § 6.1) parle d'un « délai donné » sans le chiffrer ; 7 jours par
   * défaut, surchargeable par `CIRCUIT_NOTES_DELAI_PRESENTATION_JOURS`.
   */
  delaiPresentationJours: number;
}

export const VARIABLE_DELAI_PRESENTATION = 'CIRCUIT_NOTES_DELAI_PRESENTATION_JOURS';
export const DELAI_PRESENTATION_JOURS_DEFAUT = 7;
/** Bornes du délai de présentation (jours entiers). */
export const DELAI_PRESENTATION_JOURS_MIN = 1;
export const DELAI_PRESENTATION_JOURS_MAX = 60;

export const ROLES_PAR_ETAPE_DEFAUT: Readonly<Record<EtapeDecisionnelle, readonly string[]>> =
  Object.freeze({
    SAISIE_ENSEIGNANT: ['ENSEIGNANT'],
    PRESENTATION_ETUDIANTS: ['ENSEIGNANT'],
    SECTION: ['CHEF_SECTION'],
    COMITE_PROGRAMME: ['CHEF_SECTION'],
    CONSEIL_DEPARTEMENT: ['CHEF_DEPARTEMENT'],
    COMMISSION_PEDAGOGIQUE: ['DGA_ETUDES'],
    GRAND_CONSEIL: ['DIRECTEUR_GENERAL'],
  });

/** Nom de la variable d'environnement des rôles d'une étape. */
export function variableRolesEtape(etape: EtapeDecisionnelle): string {
  return `CIRCUIT_NOTES_ROLES_${etape}`;
}

/** Forme d'un nom de rôle (`Role.nomRole`) : majuscules, chiffres, soulignés. */
const FORME_ROLE = /^[A-Z][A-Z0-9_]*$/;

function lire(env: Record<string, unknown>, cle: string): string | null {
  const valeur = env[cle];
  return typeof valeur === 'string' ? valeur.trim() : null;
}

function decouper(valeur: string): string[] {
  return [...new Set(valeur.split(',').map((role) => role.trim()).filter(Boolean))];
}

export function lireConfigCircuitNotes(env: Record<string, unknown>): ConfigCircuitNotes {
  const rolesParEtape = {} as Record<EtapeDecisionnelle, string[]>;
  for (const etape of ETAPES_DECISIONNELLES) {
    const valeur = lire(env, variableRolesEtape(etape));
    const roles = valeur ? decouper(valeur) : [];
    rolesParEtape[etape] = roles.length > 0 ? roles : [...ROLES_PAR_ETAPE_DEFAUT[etape]];
  }
  const delai = lire(env, VARIABLE_DELAI_PRESENTATION);
  return {
    rolesParEtape,
    delaiPresentationJours: delai ? Number(delai) : DELAI_PRESENTATION_JOURS_DEFAUT,
  };
}

/**
 * Anomalies bloquantes (une entrée par variable fautive, sans sa valeur). Une
 * variable absente prend la valeur par défaut ; une variable présente mais
 * vide ou mal formée est refusée plutôt que remplacée en silence.
 */
export function listerAnomaliesConfigCircuitNotes(env: Record<string, unknown>): string[] {
  const anomalies: string[] = [];
  for (const etape of ETAPES_DECISIONNELLES) {
    const cle = variableRolesEtape(etape);
    const valeur = lire(env, cle);
    if (valeur === null) continue;
    const roles = decouper(valeur);
    if (roles.length === 0) {
      anomalies.push(`${cle} : au moins un rôle attendu (liste séparée par des virgules)`);
    } else if (roles.some((role) => !FORME_ROLE.test(role))) {
      anomalies.push(`${cle} : nom de rôle invalide (majuscules, chiffres et « _ » uniquement)`);
    }
  }
  const delai = lire(env, VARIABLE_DELAI_PRESENTATION);
  if (delai !== null) {
    const jours = Number(delai);
    if (
      !/^\d+$/.test(delai) ||
      jours < DELAI_PRESENTATION_JOURS_MIN ||
      jours > DELAI_PRESENTATION_JOURS_MAX
    ) {
      anomalies.push(
        `${VARIABLE_DELAI_PRESENTATION} : nombre entier de jours attendu, entre ` +
          `${DELAI_PRESENTATION_JOURS_MIN} et ${DELAI_PRESENTATION_JOURS_MAX}`,
      );
    }
  }
  return anomalies;
}
