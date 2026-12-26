/**
 * Rôles sur les cours (CLAUDE.md, « Rôles académiques » : l'enseignant conçoit
 * ses cours, la DGA Études les valide).
 *
 * - Saisie : l'enseignant pour ses propres cours, le chef de département pour
 *   les enseignants de son département, la DGA Études pour tous.
 * - Décision : la DGA Études, jamais sur un cours dont elle est titulaire.
 * - Lecture : la même que les associations cours-classe ; `ADMIN` y figure
 *   parce qu'il crée ces associations.
 */
export const ROLES_LECTURE_COURS = ['ADMIN', 'DGA_ETUDES', 'CHEF_DEPARTEMENT', 'ENSEIGNANT'] as const;
export const ROLES_SAISIE_COURS = ['DGA_ETUDES', 'CHEF_DEPARTEMENT', 'ENSEIGNANT'] as const;
export const ROLE_DECISION_COURS = 'DGA_ETUDES';

/** Lecture de tous les cours, sans périmètre. */
export const ROLES_LECTURE_COURS_SANS_PERIMETRE = ['ADMIN', 'DGA_ETUDES'] as const;
