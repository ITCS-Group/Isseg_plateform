/**
 * Rôle autorisé à administrer les registres de numérotation et à suivre les
 * documents générés (B-06a).
 *
 * `ADMIN` uniquement : tâche d'exploitation transverse. Les modules métier
 * (relevés N-08, attestations…) demandent leurs documents par
 * `DocumentsService.demander` sous leurs propres rôles et ouvrent la lecture
 * à leurs utilisateurs par `DocumentsService.enregistrerRegleLecture`.
 */
export const ROLE_ADMIN_DOCUMENTS = 'ADMIN';
