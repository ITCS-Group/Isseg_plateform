/**
 * Mapping rôle → route du tableau de bord correspondant. Source unique de
 * vérité pour la redirection après connexion et la garde d'accès aux pages
 * protégées. Couvre les 17 rôles réellement seedés (apps/api/prisma/seed.ts) —
 * chantier d'harmonisation des routes (validé explicitement, 2026-08-21).
 *
 * Plusieurs rôles peuvent pointer vers le même dashboard frontend (ex.
 * ADMIN/SUPER_ADMIN → /admin) : cela ne fusionne PAS leurs permissions
 * backend, qui restent la seule source de vérité pour les autorisations
 * (cf. @Roles() sur chaque controller NestJS). Ce mapping ne détermine que
 * l'expérience de redirection post-connexion, jamais une permission.
 *
 * Les espaces qui ont une page sont listés dans lib/espaces.ts, qui choisit la
 * route d'arrivée. Les autres routes ci-dessous sont enregistrées mais n'ont
 * pas encore de page : un compte dont aucun rôle n'ouvre un espace existant
 * aboutit au 404 natif de Next.js. C'est un comportement assumé, pas un bug —
 * ne pas masquer ces routes manquantes par un repli arbitraire vers un espace
 * que le compte ne peut pas ouvrir.
 */
export const ROLE_DASHBOARD_ROUTES: Record<string, string> = {
  SUPER_ADMIN: "/admin",
  ADMIN: "/admin",
  ENSEIGNANT: "/enseignant",
  DGA_ETUDES: "/pedagogie",
  CHEF_DEPARTEMENT: "/pedagogie",
  CHEF_SECTION: "/pedagogie",
  SECRETAIRE_DEPARTEMENT: "/pedagogie",
  SCOLARITE: "/scolarite",
  BIBLIOTHECAIRE: "/bibliotheque",
  RESPONSABLE_BIBLIOTHEQUE: "/bibliotheque",
  RESPONSABLE_NUMERISATION: "/numerisation",
  ETUDIANT: "/etudiant",
  COMPTABLE: "/comptabilite",
  RH: "/rh",
  DAF: "/finance",
  CONTROLEUR_FINANCIER: "/finance",
  AGENT_COMPTABLE: "/finance",
  DIRECTEUR_GENERAL: "/direction",
  SECRETARIAT_CENTRAL: "/courrier",
  DIRECTEUR_INNOVATION: "/innovation",
  RESPONSABLE_PUBLICATIONS: "/publications",
  DGA_RECHERCHE: "/publications",
  RESPONSABLE_IT: "/it",
  TECHNICIEN: "/it",
  CHARGE_TRAVAUX: "/travaux",
  PARENT: "/parent",
};

/** Vrai si au moins un des rôles de l'utilisateur donne accès à cette route. */
export function isRoleAllowedForRoute(roles: string[], route: string): boolean {
  return roles.some((role) => ROLE_DASHBOARD_ROUTES[role] === route);
}
