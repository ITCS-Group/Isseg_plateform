import type { CategorieNotification, Prisma } from '@prisma/client';
import type { AuditEntity } from '../common/audit/audit.types';
import type { PrismaService } from '../database/prisma/prisma.service';

/**
 * Client accepté par `NotificationsService.notifier`.
 *
 * Même logique qu'`AuditWriteClient` : un module métier qui notifie le niveau
 * suivant d'un circuit de validation passe le `tx` de sa propre transaction,
 * pour que la notification soit validée (ou annulée) avec la mutation métier.
 */
export type NotificationWriteClient = PrismaService | Prisma.TransactionClient;

/** Notification à créer, pour un ou plusieurs destinataires. */
export interface NotifierInput {
  /** Comptes destinataires. Les doublons sont ignorés. */
  destinataireIds: string[];
  categorie: CategorieNotification;
  titre: string;
  message: string;
  /**
   * Chemin relatif dans l'application web, commençant par `/`
   * (ex. `/pedagogie/notes/123`). Une URL absolue est refusée.
   */
  lien?: string;
  /** Type de l'objet métier concerné, même vocabulaire que l'audit. */
  entity?: AuditEntity;
  /** Identifiant de l'objet métier concerné. */
  entityId?: string;
  /** Vrai quand le destinataire doit accuser explicitement la prise de connaissance. */
  requiertAccuse?: boolean;
  /** Diffusion ciblée dont les notifications font partie (B-07). */
  diffusionId?: string;
}
