import { ROLE_DASHBOARD_ROUTES } from "@/lib/routes";

export const API_MESSAGES = "/messages";
export const PAGE_MESSAGES = "/messages";
export const PAGE_ENVOYES = "/messages/envoyes";
export const PAGE_ECRIRE = "/messages/nouveau";

/** Valeurs par défaut de MESSAGERIE_* (apps/api/src/messagerie/messagerie.config.ts). */
export const CONTENU_MAX = 5000;
export const DESTINATAIRES_MAX = 50;

/** Tout le personnel : la recherche d'un destinataire est fermée aux étudiants et aux parents. */
export const ROLES_ESPACE_MESSAGES: readonly string[] = Object.keys(ROLE_DASHBOARD_ROUTES).filter(
  (role) => role !== "ETUDIANT" && role !== "PARENT",
);

const NOMS_AFFICHES = 3;

/** « Fatou Diallo, Ibrahim Camara et 4 autres ». */
export function nomsDe(personnes: { nom: string; prenom: string }[]): string {
  const noms = personnes.map((p) => `${p.prenom} ${p.nom}`);
  const reste = noms.length - NOMS_AFFICHES;
  if (reste <= 0) return noms.join(", ");
  return `${noms.slice(0, NOMS_AFFICHES).join(", ")} et ${reste} autre${reste > 1 ? "s" : ""}`;
}
