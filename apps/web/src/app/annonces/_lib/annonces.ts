/**
 * Qui peut envoyer une annonce : valeur par défaut de `DIFFUSION_ROLES_EMETTEURS`
 * (apps/api/src/notifications/diffusions/diffusions.config.ts), puis les rôles à
 * périmètre, que l'API limite à leur département ou à leur section.
 */
export const ROLES_ESPACE_ANNONCES: readonly string[] = [
  "ADMIN",
  "DIRECTEUR_GENERAL",
  "DGA_ETUDES",
  "SECRETARIAT_CENTRAL",
  "SCOLARITE",
  "CHEF_DEPARTEMENT",
  "CHEF_SECTION",
  "SECRETAIRE_DEPARTEMENT",
];
