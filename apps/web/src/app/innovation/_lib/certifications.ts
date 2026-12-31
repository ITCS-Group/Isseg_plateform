import {
  BADGE_A_FAIRE,
  BADGE_DEFAVORABLE,
  BADGE_FAVORABLE,
} from "@/components/diplomes/signataire";
import type { ParticipantCertification } from "@/lib/types/certifications";

/** Valeurs par défaut de `CERTIFICATIONS_ROLES_GESTION` et `CERTIFICATIONS_ROLES_LECTURE` (API). */
const ROLES_GESTION: readonly string[] = ["DIRECTEUR_INNOVATION"];
export const ROLES_ESPACE_INNOVATION: readonly string[] = [...ROLES_GESTION, "DIRECTEUR_GENERAL"];
export const gereCertifications = (roles: readonly string[] = []) => ROLES_GESTION.some((r) => roles.includes(r));

export const API_CERTIFICATIONS = "/certifications";
export const PAGE_CERTIFICATIONS = "/innovation";
export const pageSession = (id: string) => `${PAGE_CERTIFICATIONS}/sessions/${id}`;
export const pageParticipant = (id: string) => `${PAGE_CERTIFICATIONS}/participants/${id}`;

/** Miroirs des limites de certifications.dto.ts (API). */
export const INTITULE_MAX = 300;
export const JOURNEES_PAR_AJOUT = 31;
export const MOTIF_ECHEC_MAX = 500;

export const RESULTATS = {
  EN_ATTENTE: "Pas encore prononcé",
  REUSSI: "Réussite",
  NON_REUSSI: "Échec",
} as const;

export function badgeResultat(reussi: boolean | null) {
  if (reussi === null) return { label: "À prononcer", className: BADGE_A_FAIRE };
  return reussi
    ? { label: RESULTATS.REUSSI, className: BADGE_FAVORABLE }
    : { label: RESULTATS.NON_REUSSI, className: BADGE_DEFAVORABLE };
}

/** « Présent 8 jours sur 10 (80 %) », ou ce qui manque pour le dire. */
export function phraseAssiduite({ journees, relevees, presents, taux }: ParticipantCertification["assiduite"]): string {
  if (journees === 0) return "Aucune journée de présence prévue";
  if (relevees === 0) return "Présence pas encore relevée";
  const reste = journees - relevees;
  return `Présent ${presents} jour(s) sur ${journees} (${taux} %)${reste > 0 ? `, ${reste} à relever` : ""}`;
}

export function phraseCertificat(c: NonNullable<ParticipantCertification["certificat"]>): string {
  if (c.revoqueLe) return `Certificat n° ${c.numero} révoqué`;
  if (c.statut === "GENERE") return `Certificat n° ${c.numero}`;
  if (c.statut === "ECHEC") return `Certificat n° ${c.numero} : le PDF n'a pas pu être préparé`;
  return `Certificat n° ${c.numero} : PDF en préparation`;
}

const JOUR_MS = 86_400_000;

/** Journées du `du` au `au` compris (AAAA-MM-JJ), hors samedis et dimanches si demandé. */
export function journeesEntre(du: string, au: string, sansWeekEnd: boolean): string[] {
  const [debut, fin] = [Date.parse(du), Date.parse(au || du)];
  const jours: string[] = [];
  // Une session peut durer des mois : on s'arrête dès que la limite de l'API est dépassée.
  for (let t = debut; t <= fin && jours.length <= JOURNEES_PAR_AJOUT; t += JOUR_MS) {
    const date = new Date(t);
    if (!sansWeekEnd || (date.getUTCDay() !== 0 && date.getUTCDay() !== 6)) jours.push(date.toISOString().slice(0, 10));
  }
  return jours;
}

export const jourLong = (iso: string) =>
  new Date(iso).toLocaleDateString("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
