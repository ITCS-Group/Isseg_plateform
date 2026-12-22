import { ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { OutboxEventStatus, Prisma } from '@prisma/client';
import { metaPagination } from '../academic/academic.helpers';
import { AuditService } from '../common/audit/audit.service';
import { PrismaService } from '../database/prisma/prisma.service';
import { ListOutboxQueryDto } from './dto/list-outbox-query.dto';
import {
  OutboxEventResponseDto,
  PaginatedOutboxEventResponseDto,
} from './dto/outbox-event.response.dto';

/** Champs exposés : jamais le `payload`. */
const OUTBOX_SELECT = {
  id: true,
  aggregateId: true,
  eventType: true,
  status: true,
  attempts: true,
  lastError: true,
  createdAt: true,
  availableAt: true,
  processedAt: true,
} satisfies Prisma.OutboxEventSelect;

/**
 * Suivi et relance manuelle des événements d'outbox (chantier B-05a),
 * réservés à `ADMIN` par le contrôleur.
 */
@Injectable()
export class OutboxAdminService {
  private readonly logger = new Logger(OutboxAdminService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async findAll(query: ListOutboxQueryDto): Promise<PaginatedOutboxEventResponseDto> {
    const where: Prisma.OutboxEventWhereInput = {
      status: query.statut,
      eventType: query.type,
    };

    const [rows, total] = await Promise.all([
      this.prisma.outboxEvent.findMany({
        where,
        select: OUTBOX_SELECT,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: (query.page - 1) * query.limit,
        take: query.limit,
      }),
      this.prisma.outboxEvent.count({ where }),
    ]);

    return { data: rows, meta: metaPagination(total, query.page, query.limit) };
  }

  /**
   * Remet un événement `FAILED` en `PENDING`, disponible immédiatement, avec
   * un compteur de tentatives remis à zéro (un type non réessayable n'aura
   * de nouveau qu'une seule tentative). `lastError` est conservé jusqu'à la
   * prochaine issue, pour garder la trace de l'échec.
   *
   * Seul moyen de rejouer un événement non réessayable (finance, notes).
   * Mise à jour conditionnelle (`status = FAILED`) et audit `UPDATE` dans la
   * même transaction : deux relances simultanées ne produisent qu'un effet.
   */
  async relancer(id: string, actorId: string): Promise<OutboxEventResponseDto> {
    const evenement = await this.prisma.$transaction(
      async (tx) => {
        const avant = await tx.outboxEvent.findUnique({
          where: { id },
          select: { status: true, eventType: true, attempts: true },
        });
        if (!avant) {
          throw new NotFoundException(`Événement d'outbox ${id} introuvable`);
        }
        if (avant.status !== OutboxEventStatus.FAILED) {
          throw new ConflictException(
            `Seul un événement FAILED peut être relancé (statut actuel : ${avant.status})`,
          );
        }

        const { count } = await tx.outboxEvent.updateMany({
          where: { id, status: OutboxEventStatus.FAILED },
          data: {
            status: OutboxEventStatus.PENDING,
            attempts: 0,
            availableAt: new Date(),
            lockedAt: null,
          },
        });
        if (count === 0) {
          throw new ConflictException(`L'événement ${id} a changé de statut entre-temps`);
        }

        await this.audit.record(tx, {
          action: 'UPDATE',
          entity: 'OutboxEvent',
          entityId: id,
          actorId,
          details: {
            eventType: avant.eventType,
            de: OutboxEventStatus.FAILED,
            vers: OutboxEventStatus.PENDING,
            tentativesPrecedentes: avant.attempts,
          },
        });

        return tx.outboxEvent.findUniqueOrThrow({ where: { id }, select: OUTBOX_SELECT });
      },
      { timeout: 10_000, maxWait: 5_000 },
    );

    this.logger.log(`Événement ${id} (${evenement.eventType}) relancé par ${actorId}`);
    return evenement;
  }
}
