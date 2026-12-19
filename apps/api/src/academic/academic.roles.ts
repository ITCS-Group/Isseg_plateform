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
