/** Miroir de `ROLES_ECRITURE_SECTIONS` (apps/api/src/academic/academic.roles.ts). */
const ROLES_GESTION_SECTIONS = ["ADMIN", "DGA_ETUDES"];

/** Miroir de `ROLES_LECTURE_REFERENTIELS` : l'API refuse les filières aux autres lecteurs des sections. */
const ROLES_LECTURE_FILIERES = ["ADMIN", "SCOLARITE", "DGA_ETUDES", "CHEF_DEPARTEMENT"];

const a = (admis: string[]) => (roles: readonly string[] = []) => roles.some((r) => admis.includes(r));

export const gereLesSections = a(ROLES_GESTION_SECTIONS);
export const litLesFilieres = a(ROLES_LECTURE_FILIERES);
