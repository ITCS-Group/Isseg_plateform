import { ROLE_DASHBOARD_ROUTES } from "@/lib/routes";
import type { DestinataireDto, MessageResponseDto } from "@/lib/types/messagerie";

export const API_MESSAGES = "/messages";
export const PAGE_MESSAGES = "/messages";
export const PAGE_ENVOYES = "/messages/envoyes";
export const PAGE_ECRIRE = "/messages/nouveau";

/** Valeurs par défaut de MESSAGERIE_* (apps/api/src/messagerie/messagerie.config.ts). */
export const CONTENU_MAX = 5000;
export const DESTINATAIRES_MAX = 50;
export const PIECES_MAX = 5;

/** Tout le personnel : la recherche d'un destinataire est fermée aux étudiants et aux parents. */
export const ROLES_ESPACE_MESSAGES: readonly string[] = Object.keys(ROLE_DASHBOARD_ROUTES).filter(
  (role) => role !== "ETUDIANT" && role !== "PARENT",
);

export const estNonLu = (m: MessageResponseDto, moi: string | undefined) =>
  !m.luLe && m.expediteurId !== moi && m.destinataires.some((d) => d.id === moi);

/** Accusé d'un message envoyé : « Lu », « Pas encore lu » ou « Lu par 2 sur 5 ». */
export function etatLecture(m: MessageResponseDto): string {
  const lus = m.nombreLectures ?? 0;
  if (lus === 0) return "Pas encore lu";
  return m.destinataires.length === 1 ? "Lu" : `Lu par ${lus} sur ${m.destinataires.length}`;
}

/**
 * À qui répondre : l'auteur du message (ou, pour le sien, ceux à qui l'on avait
 * écrit), et tous ceux qui y prennent part.
 */
export function interlocuteurs(m: MessageResponseDto, moi: string | undefined) {
  const autres = m.destinataires.filter((d) => d.id !== moi);
  if (m.expediteurId === moi) return { auteur: autres, tous: autres };
  const auteur: DestinataireDto = { id: m.expediteurId, nom: m.expediteurNom, prenom: m.expediteurPrenom };
  return { auteur: [auteur], tous: [auteur, ...autres.filter((d) => d.id !== auteur.id)] };
}

const NOMS_AFFICHES = 3;

/** « Fatou Diallo, Ibrahim Camara et 4 autres ». */
export function nomsDe(personnes: { nom: string; prenom: string }[]): string {
  const noms = personnes.map((p) => `${p.prenom} ${p.nom}`);
  const reste = noms.length - NOMS_AFFICHES;
  if (reste <= 0) return noms.join(", ");
  return `${noms.slice(0, NOMS_AFFICHES).join(", ")} et ${reste} autre${reste > 1 ? "s" : ""}`;
}
