/**
 * Types miroir des DTO backend des notifications transverses
 * (apps/api/src/notifications/dto/notification.response.dto.ts) et de l'enum
 * Prisma `CategorieNotification` (apps/api/prisma/schema.prisma).
 *
 * Les dates arrivent sérialisées en chaînes ISO 8601.
 */

import type { Paginated } from "../pagination";

export type CategorieNotification =
  | "VALIDATION_NOTES"
  | "INSCRIPTION"
  | "FINANCE"
  | "COURRIER"
  | "SUPPORT_IT"
  | "SYSTEME"
  | "ANNONCE"
  | "TRAVAUX"
  | "MEMOIRE"
  | "EMPLOI_DU_TEMPS";

/** Libellés affichés dans le centre de notifications. */
export const CATEGORIE_NOTIFICATION_LABELS: Record<CategorieNotification, string> = {
  VALIDATION_NOTES: "Validation des notes",
  INSCRIPTION: "Inscription",
  FINANCE: "Finance",
  COURRIER: "Courrier",
  SUPPORT_IT: "Support IT",
  SYSTEME: "Système",
  ANNONCE: "Annonce",
  TRAVAUX: "Travaux",
  MEMOIRE: "Mémoire",
  EMPLOI_DU_TEMPS: "Emploi du temps",
};

/** `NotificationResponseDto` — notification vue par son destinataire. */
export interface NotificationDto {
  id: string;
  categorie: CategorieNotification;
  titre: string;
  message: string;
  /** Chemin relatif de l'application web (ex. `/pedagogie/notes/123`), ou null. */
  lien: string | null;
  entity: string | null;
  entityId: string | null;
  /** Vrai quand un accusé de prise de connaissance explicite est attendu. */
  requiertAccuse: boolean;
  lueLe: string | null;
  accuseLe: string | null;
  createdAt: string;
}

/** `PaginatedNotificationResponseDto` — `GET /notifications`. */
export type PaginatedNotifications = Paginated<NotificationDto>;

/**
 * `NotificationCountResponseDto` — `GET /notifications/non-lues/compte`
 * (nombre de non lues) et `PATCH /notifications/tout-lire` (nombre de
 * notifications effectivement passées à l'état lu).
 */
export interface NotificationCountDto {
  count: number;
}
