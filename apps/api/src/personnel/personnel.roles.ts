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
 * Périmètre (chantier B-03) : `CHEF_DEPARTEMENT` ne lit que le personnel
 * rattaché au département qu'il dirige (`Personnel.departementId`) ; les
 * autres rôles de lecture voient tout (`ROLES_LECTURE_SANS_PERIMETRE_PERSONNEL`).
 */
export const ROLES_ECRITURE_PERSONNEL = ['ADMIN', 'RH'] as const;

export const ROLES_LECTURE_PERSONNEL = [
  'ADMIN',
  'RH',
  'DGA_ETUDES',
  'DIRECTEUR_GENERAL',
  'CHEF_DEPARTEMENT',
] as const;

/** Rôles de lecture du personnel non restreints par le périmètre (B-03). */
export const ROLES_LECTURE_SANS_PERIMETRE_PERSONNEL = [
  'ADMIN',
  'RH',
  'DGA_ETUDES',
  'DIRECTEUR_GENERAL',
] as const;
