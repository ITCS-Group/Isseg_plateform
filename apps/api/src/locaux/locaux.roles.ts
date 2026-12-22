/**
 * Rôle autorisé à créer et modifier les locaux (chantier B-08).
 *
 * `ADMIN` uniquement : le référentiel appartient à l'administration (services
 * généraux) et n'a qu'un seul gestionnaire. Hypothèse de première version : si
 * un rôle dédié aux services généraux est créé plus tard, il remplacera ou
 * complétera cette valeur.
 *
 * La lecture n'est restreinte à aucun rôle : tout utilisateur authentifié peut
 * consulter les locaux (donnée non sensible).
 */
export const ROLE_ECRITURE_LOCAUX = 'ADMIN';
