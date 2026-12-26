import { ROLES_ESPACE_PEDAGOGIE } from "@/app/pedagogie/_lib/diplomes";
import { ROLES_ESPACE_SCOLARITE } from "@/app/scolarite/_lib/inscriptions";

export const PAGE_INSTALLATIONS_SCOLARITE = "/scolarite/installations";
export const PAGE_INSTALLATIONS_PEDAGOGIE = "/pedagogie/installations";

/** Espaces qui ont l'écran ; le premier ouvert au compte reçoit les notifications d'écart. */
export const ESPACES_INSTALLATIONS = [
  { page: PAGE_INSTALLATIONS_SCOLARITE, roles: ROLES_ESPACE_SCOLARITE as readonly string[] },
  { page: PAGE_INSTALLATIONS_PEDAGOGIE, roles: ROLES_ESPACE_PEDAGOGIE as readonly string[] },
];

/** Valeur par défaut de `INSTALLATION_ROLES_SAISIE` ; l'API limite le chef à ses sections. */
export const peutInstaller = (roles: readonly string[]) => roles.includes("CHEF_SECTION");

/** Miroirs de AnnulerInstallationDto et AlerteEcartDto. */
export const MOTIF_MAX = 500;
export const PRECISIONS_MAX = 1000;

/** Classes de l'année active et leurs effectifs, en une page : le plafond de l'API. */
export const API_ECARTS = "/installations/ecarts?limit=100";
