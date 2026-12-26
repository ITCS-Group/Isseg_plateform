export const PAGE_RESULTATS_PEDAGOGIE = "/pedagogie/resultats-annuels";
export const PAGE_RESULTATS_SCOLARITE = "/scolarite/resultats-annuels";

/**
 * L'API ouvre aussi les résultats au directeur général, au chef de section et
 * au secrétariat de département, mais pas la liste des classes
 * (ROLES_LECTURE_REFERENTIELS), sans laquelle ils ne peuvent en choisir aucune.
 */
export const ROLES_RESULTATS_PEDAGOGIE = ["DGA_ETUDES", "CHEF_DEPARTEMENT"];
export const ROLES_RESULTATS_SCOLARITE = ["SCOLARITE"];
