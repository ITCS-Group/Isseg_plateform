import { ROLES_ESPACE_ENSEIGNANT } from "../../enseignant/_lib/saisie";
import { PAGE_LOTS, PAGE_LOTS_ENSEIGNANT, ROLES_VALIDATION_NOTES } from "./lots-notes";

/**
 * Destinataires du dépôt qui ne valident pas les notes. L'API l'ouvre aussi à
 * ADMIN : accès à revoir au titre du moindre privilège, donc sans écran.
 */
export const ROLES_DEPOT_SCOLARITE = ["SCOLARITE"];
export const ROLES_DEPOT_DEPARTEMENT = ["SECRETAIRE_DEPARTEMENT"];

export const PAGE_DEPOTS_SCOLARITE = "/scolarite/notes";
export const PAGE_DEPOTS_DEPARTEMENT = "/pedagogie/depots";

/**
 * Où ce compte lit le lot de l'adresse, ou `null` s'il est au bon endroit ou
 * n'y a pas accès. Les notifications de l'API mènent toutes à
 * `/pedagogie/lots-notes/:id` (circuit) ou `…/:id/depot` (publication).
 */
export function adresseDuLot(pathname: string, roles: readonly string[]): string | null {
  const [, id, depot] = pathname.match(new RegExp(`^${PAGE_LOTS}/([^/]+)(/depot)?/?$`)) ?? [];
  if (!id) return null;
  const a = (admis: readonly string[]) => admis.some((r) => roles.includes(r));

  // La Scolarité ouvre tout dépôt, un validateur seulement ceux de son périmètre.
  if (depot && a(ROLES_DEPOT_SCOLARITE)) return `${PAGE_DEPOTS_SCOLARITE}/${id}`;
  if (a(ROLES_VALIDATION_NOTES)) return depot ? `${PAGE_LOTS}/${id}` : null;
  if (!depot && a(ROLES_ESPACE_ENSEIGNANT)) return `${PAGE_LOTS_ENSEIGNANT}/${id}`;
  if (a(ROLES_DEPOT_DEPARTEMENT)) return `${PAGE_DEPOTS_DEPARTEMENT}/${id}`;
  if (a(ROLES_DEPOT_SCOLARITE)) return `${PAGE_DEPOTS_SCOLARITE}/${id}`;
  if (a(ROLES_ESPACE_ENSEIGNANT)) return `${PAGE_LOTS_ENSEIGNANT}/${id}`;
  return null;
}
