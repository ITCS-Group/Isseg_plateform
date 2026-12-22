/**
 * Rôles autorisés sur le référentiel du personnel (chantier B-02), regroupés
 * ici pour être ajustés en un seul endroit.
 *
 * - Écriture (création, modification, désactivation) : `ADMIN` et `RH`, le
 *   service des ressources humaines étant propriétaire du référentiel.
 * - Lecture : les rôles qui désignent ou encadrent du personnel.
 *
 * Le `RolesGuard` applique une logique OU et `ADMIN` n'y bénéficie d'aucun
 * passe-droit implicite : il figure donc explicitement dans les deux listes.
 *
 * TODO(B-03) : `CHEF_DEPARTEMENT` voit aujourd'hui tout le personnel ; le
 * filtre de périmètre (son seul département) arrive avec B-03.
 */
export const ROLES_ECRITURE_PERSONNEL = ['ADMIN', 'RH'] as const;

export const ROLES_LECTURE_PERSONNEL = [
  'ADMIN',
  'RH',
  'DGA_ETUDES',
  'DIRECTEUR_GENERAL',
  'CHEF_DEPARTEMENT',
] as const;
