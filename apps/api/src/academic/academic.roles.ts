/**
 * Rôles autorisés sur les référentiels académiques (P0-04).
 *
 * - Écriture (création, modification, suppression, activation) : `ADMIN`
 *   uniquement — un référentiel commun n'a qu'un seul gestionnaire.
 * - Lecture : les services qui consomment ces référentiels au quotidien.
 *
 * Le `RolesGuard` applique une logique OU et `ADMIN` n'y bénéficie d'aucun
 * passe-droit implicite : il doit donc figurer explicitement dans la liste de
 * lecture.
 */
export const ROLES_LECTURE_REFERENTIELS = [
  'ADMIN',
  'SCOLARITE',
  'DGA_ETUDES',
  'CHEF_DEPARTEMENT',
] as const;

export const ROLE_ECRITURE_REFERENTIELS = 'ADMIN';

/**
 * Rôles de lecture des référentiels qui voient tout, sans filtre de périmètre
 * (chantier B-03). `CHEF_DEPARTEMENT` n'y figure pas : il ne lit que son
 * département, ses sections, ses filières et leurs classes
 * (`perimetre/perimetre.service.ts`).
 */
export const ROLES_LECTURE_SANS_PERIMETRE_REFERENTIELS = ['ADMIN', 'SCOLARITE', 'DGA_ETUDES'] as const;

/**
 * Sections académiques (chantier B-03).
 *
 * - Écriture (création, modification, désactivation, chef de section) :
 *   `ADMIN` et `DGA_ETUDES`, qui organise les départements et leurs sections.
 * - Lecture : les rôles de lecture des référentiels, plus `CHEF_SECTION` et
 *   `SECRETAIRE_DEPARTEMENT`, restreints à leur périmètre comme
 *   `CHEF_DEPARTEMENT`.
 */
export const ROLES_ECRITURE_SECTIONS = ['ADMIN', 'DGA_ETUDES'] as const;

export const ROLES_LECTURE_SECTIONS = [
  ...ROLES_LECTURE_REFERENTIELS,
  'CHEF_SECTION',
  'SECRETAIRE_DEPARTEMENT',
] as const;
