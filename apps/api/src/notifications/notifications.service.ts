import { randomUUID } from 'node:crypto';
import { Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuditService } from '../common/audit/audit.service';
import type { AuditEntity } from '../common/audit/audit.types';
import type { PaginationMetaDto } from '../common/dto/pagination.dto';
import { PrismaService } from '../database/prisma/prisma.service';
import { CopiesEmailService } from './copies-email/copies-email.service';
import { ListNotificationsQueryDto } from './dto/list-notifications-query.dto';
import {
  NotificationResponseDto,
  PaginatedNotificationResponseDto,
} from './dto/notification.response.dto';
import type { NotificationWriteClient, NotifierInput } from './notifications.types';

/**
 * Champs renvoyés au destinataire. Aucune relation : réponse la plus légère
 * possible (contraintes réseau, `.claude/CLAUDE.md`).
 */
const NOTIFICATION_SELECT = {
  id: true,
  categorie: true,
  titre: true,
  message: true,
  lien: true,
  entity: true,
  entityId: true,
  requiertAccuse: true,
  lueLe: true,
  accuseLe: true,
  createdAt: true,
} satisfies Prisma.NotificationSelect;

/** Bornes de saisie : une notification est un signal court, pas un document. */
const TITRE_MAX = 200;
const MESSAGE_MAX = 2000;
const LIEN_MAX = 500;

/**
 * Chemin relatif de l'application web : commence par un seul `/`, sans `//`
 * (URL relative au protocole), sans antislash (que les navigateurs
 * normalisent en `/`, `/\exemple.org` équivaut à `//exemple.org`), sans
 * espace ni caractère de contrôle. Commencer par `/` exclut tout schéma
 * (`https:`, `javascript:`…).
 */
const LIEN_RELATIF = /^(?!.*\/\/)\/[^\s\\\p{Cc}]*$/u;

/**
 * Indique si une valeur est un lien acceptable pour une notification.
 * Exporté pour être testé isolément.
 */
export function estLienRelatifValide(lien: string): boolean {
  return lien.length <= LIEN_MAX && LIEN_RELATIF.test(lien);
}

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    @Optional() private readonly copiesEmail?: CopiesEmailService,
  ) {}

  // ── Création (API interne, aucune route HTTP) ─────────────────────────────

  /**
   * Crée une notification par destinataire et renvoie leurs identifiants.
   *
   * Réservée aux autres services : il n'existe pas de route HTTP de création.
   * `client` suit la même règle qu'`AuditService.record` : un appelant qui
   * notifie au sein de sa transaction métier passe son `tx`, pour que la
   * notification et son audit soient annulés avec la mutation métier. Si
   * l'appelant passe `PrismaService`, le service ouvre lui-même une
   * transaction, pour que notifications et audit restent atomiques.
   *
   * Une entrée invalide (titre vide, lien absolu…) est une erreur de
   * programmation de l'appelant : elle lève une `Error` (500), pas une 400,
   * et annule la transaction de l'appelant.
   */
  async notifier(
    client: NotificationWriteClient,
    input: NotifierInput,
    actorId: string | null,
  ): Promise<string[]> {
    this.valider(input);

    const destinataireIds = [...new Set(input.destinataireIds)];
    if (destinataireIds.length === 0) {
      this.logger.warn(`Notification sans destinataire ignorée (${input.categorie} : ${input.titre})`);
      return [];
    }

    if ('$transaction' in client) {
      return client.$transaction((tx) => this.ecrire(tx, input, destinataireIds, actorId));
    }
    return this.ecrire(client, input, destinataireIds, actorId);
  }

  private async ecrire(
    client: Prisma.TransactionClient,
    input: NotifierInput,
    destinataireIds: string[],
    actorId: string | null,
  ): Promise<string[]> {
    // Identifiants générés ici : `createMany` ne renvoie que le nombre de
    // lignes, or l'audit a besoin de l'identifiant de chaque notification.
    const lignes = destinataireIds.map((destinataireId) => ({
      id: randomUUID(),
      destinataireId,
      categorie: input.categorie,
      titre: input.titre,
      message: input.message,
      lien: input.lien ?? null,
      entity: input.entity ?? null,
      entityId: input.entityId ?? null,
      requiertAccuse: input.requiertAccuse ?? false,
      diffusionId: input.diffusionId ?? null,
    }));

    await client.notification.createMany({ data: lignes });

    // Une entrée d'audit PAR notification, et non une entrée récapitulative :
    // la lecture et l'accusé sont audités par notification, l'historique
    // complet d'une notification se retrouve donc par l'index
    // (entity, entityId) d'AuditLog. Écrites en une seule requête : une
    // publication de notes notifie chaque étudiant du lot dans la
    // transaction de la publication (N-04).
    await this.audit.recordMany(
      client,
      lignes.map((ligne) => ({
        action: 'CREATE' as const,
        entity: 'Notification' as const,
        entityId: ligne.id,
        actorId,
        details: {
          destinataireId: ligne.destinataireId,
          categorie: ligne.categorie,
          objetEntity: ligne.entity,
          objetEntityId: ligne.entityId,
          requiertAccuse: ligne.requiertAccuse,
          ...(ligne.diffusionId ? { diffusionId: ligne.diffusionId } : {}),
        },
      })),
    );

    await this.copiesEmail?.demander(client, input, lignes);

    return lignes.map((ligne) => ligne.id);
  }

  private valider(input: NotifierInput): void {
    const titre = input.titre?.trim() ?? '';
    const message = input.message?.trim() ?? '';
    if (titre.length === 0 || titre.length > TITRE_MAX) {
      throw new Error(`Notification : titre vide ou de plus de ${TITRE_MAX} caractères.`);
    }
    if (message.length === 0 || message.length > MESSAGE_MAX) {
      throw new Error(`Notification : message vide ou de plus de ${MESSAGE_MAX} caractères.`);
    }
    if (input.lien !== undefined && !estLienRelatifValide(input.lien)) {
      throw new Error(
        "Notification : le lien doit être un chemin relatif de l'application web (commençant par « / »).",
      );
    }
    if ((input.entity === undefined) !== (input.entityId === undefined)) {
      throw new Error('Notification : entity et entityId vont ensemble.');
    }
  }

  // ── Lecture (utilisateur courant uniquement) ──────────────────────────────

  async findMine(
    query: ListNotificationsQueryDto,
    utilisateurId: string,
  ): Promise<PaginatedNotificationResponseDto> {
    const where: Prisma.NotificationWhereInput = {
      destinataireId: utilisateurId,
      ...(query.nonLues === true ? { lueLe: null } : {}),
    };

    const [data, total] = await Promise.all([
      this.prisma.notification.findMany({
        where,
        select: NOTIFICATION_SELECT,
        orderBy: { createdAt: 'desc' },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.notification.count({ where }),
    ]);

    const meta: PaginationMetaDto = {
      total,
      page: query.page,
      limit: query.limit,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    };
    return { data, meta };
  }

  async countUnread(utilisateurId: string): Promise<{ count: number }> {
    const count = await this.prisma.notification.count({
      where: { destinataireId: utilisateurId, lueLe: null },
    });
    return { count };
  }

  // ── Lecture / accusé ──────────────────────────────────────────────────────
  //
  // Toutes les requêtes filtrent sur `{ id, destinataireId }` : la
  // notification d'un autre utilisateur est indiscernable d'une notification
  // inexistante (404, jamais 403). Les mises à jour sont conditionnelles
  // (`lueLe: null`, `accuseLe: null`) : rejouer la requête, par exemple après
  // une coupure réseau, ne modifie rien et n'écrit aucun audit.

  async markAsRead(id: string, utilisateurId: string): Promise<NotificationResponseDto> {
    return this.prisma.$transaction(async (tx) => {
      const maintenant = new Date();
      const { count } = await tx.notification.updateMany({
        where: { id, destinataireId: utilisateurId, lueLe: null },
        data: { lueLe: maintenant },
      });

      if (count > 0) {
        await this.audit.record(tx, {
          action: 'UPDATE',
          entity: 'Notification',
          entityId: id,
          actorId: utilisateurId,
          details: { operation: 'LECTURE', lueLe: maintenant.toISOString() },
        });
      }

      return this.findOwnedOrThrow(tx, id, utilisateurId);
    });
  }

  async acknowledge(id: string, utilisateurId: string): Promise<NotificationResponseDto> {
    return this.prisma.$transaction(async (tx) => {
      const maintenant = new Date();
      const accuse = await tx.notification.updateMany({
        where: { id, destinataireId: utilisateurId, accuseLe: null },
        data: { accuseLe: maintenant },
      });

      if (accuse.count > 0) {
        // Un accusé vaut lecture : on pose `lueLe` seulement s'il est vide,
        // pour ne pas écraser la date de première lecture.
        const lecture = await tx.notification.updateMany({
          where: { id, destinataireId: utilisateurId, lueLe: null },
          data: { lueLe: maintenant },
        });

        await this.audit.record(tx, {
          action: 'UPDATE',
          entity: 'Notification',
          entityId: id,
          actorId: utilisateurId,
          details: {
            operation: 'ACCUSE',
            accuseLe: maintenant.toISOString(),
            lueParAccuse: lecture.count > 0,
          },
        });
      }

      return this.findOwnedOrThrow(tx, id, utilisateurId);
    });
  }

  /**
   * API interne : lit les notifications d'un utilisateur sur des objets qu'il
   * vient d'ouvrir ailleurs que par la cloche (ex. un message, depuis sa liste).
   */
  async marquerLuesPourObjets(
    tx: Prisma.TransactionClient,
    entity: AuditEntity,
    entityIds: string[],
    utilisateurId: string,
  ): Promise<void> {
    const concernees = await tx.notification.findMany({
      where: { destinataireId: utilisateurId, entity, entityId: { in: entityIds }, lueLe: null },
      select: { id: true },
    });
    if (concernees.length === 0) return;
    const maintenant = new Date();
    await tx.notification.updateMany({
      where: { id: { in: concernees.map((n) => n.id) }, lueLe: null },
      data: { lueLe: maintenant },
    });
    await this.audit.recordMany(
      tx,
      concernees.map((n) => ({
        action: 'UPDATE' as const,
        entity: 'Notification' as const,
        entityId: n.id,
        actorId: utilisateurId,
        details: { operation: 'LECTURE', lueLe: maintenant.toISOString() },
      })),
    );
  }

  async markAllAsRead(utilisateurId: string): Promise<{ count: number }> {
    return this.prisma.$transaction(async (tx) => {
      const maintenant = new Date();
      const { count } = await tx.notification.updateMany({
        where: { destinataireId: utilisateurId, lueLe: null },
        data: { lueLe: maintenant },
      });

      // Une seule entrée pour l'opération groupée. Il n'y a pas d'identifiant
      // de notification unique à citer : `entityId` porte l'identifiant du
      // destinataire, dont toutes les notifications non lues sont concernées.
      if (count > 0) {
        await this.audit.record(tx, {
          action: 'UPDATE',
          entity: 'Notification',
          entityId: utilisateurId,
          actorId: utilisateurId,
          details: { operation: 'TOUT_LIRE', count, lueLe: maintenant.toISOString() },
        });
      }

      return { count };
    });
  }

  private async findOwnedOrThrow(
    client: Prisma.TransactionClient,
    id: string,
    utilisateurId: string,
  ): Promise<NotificationResponseDto> {
    const row = await client.notification.findFirst({
      where: { id, destinataireId: utilisateurId },
      select: NOTIFICATION_SELECT,
    });
    if (!row) {
      throw new NotFoundException(`Notification introuvable (id: ${id})`);
    }
    return row;
  }
}
