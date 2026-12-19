import { Controller, Get, Param, ParseUUIDPipe, Patch, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../auth/interfaces/auth.interfaces';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { ListNotificationsQueryDto } from './dto/list-notifications-query.dto';
import {
  NotificationCountResponseDto,
  NotificationResponseDto,
  PaginatedNotificationResponseDto,
} from './dto/notification.response.dto';
import { NotificationsService } from './notifications.service';

/**
 * Notifications de l'utilisateur connecté. Ouvert à tout rôle authentifié
 * (guard JWT global, aucun `@Roles()`) : chacun ne voit et ne modifie que ses
 * propres notifications. Aucune route de création : les notifications sont
 * émises par les modules métier via `NotificationsService.notifier`.
 */
@ApiTags('Notifications')
@ApiBearerAuth('JWT')
@Controller({ path: 'notifications', version: '1' })
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  // ── GET /api/v1/notifications ────────────────────────────────────────────

  @Get()
  @ApiOperation({
    summary: 'Lister mes notifications',
    description: 'Notifications de l’utilisateur connecté uniquement, de la plus récente à la plus ancienne.',
  })
  @ApiResponse({ status: 200, type: PaginatedNotificationResponseDto })
  findMine(
    @Query() query: ListNotificationsQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<PaginatedNotificationResponseDto> {
    return this.notificationsService.findMine(query, user.id);
  }

  // ── GET /api/v1/notifications/non-lues/compte ────────────────────────────

  @Get('non-lues/compte')
  @ApiOperation({ summary: 'Compter mes notifications non lues (en-tête du portail)' })
  @ApiResponse({ status: 200, type: NotificationCountResponseDto })
  countUnread(@CurrentUser() user: AuthenticatedUser): Promise<NotificationCountResponseDto> {
    return this.notificationsService.countUnread(user.id);
  }

  // ── PATCH /api/v1/notifications/tout-lire ────────────────────────────────

  @Patch('tout-lire')
  @ApiOperation({
    summary: 'Marquer toutes mes notifications comme lues',
    description: 'Renvoie le nombre de notifications effectivement passées à l’état lu.',
  })
  @ApiResponse({ status: 200, type: NotificationCountResponseDto })
  markAllAsRead(@CurrentUser() user: AuthenticatedUser): Promise<NotificationCountResponseDto> {
    return this.notificationsService.markAllAsRead(user.id);
  }

  // ── PATCH /api/v1/notifications/:id/lue ──────────────────────────────────

  @Patch(':id/lue')
  @ApiOperation({ summary: 'Marquer une notification comme lue (idempotent)' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: NotificationResponseDto })
  @ApiResponse({ status: 404, description: 'Notification introuvable' })
  markAsRead(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<NotificationResponseDto> {
    return this.notificationsService.markAsRead(id, user.id);
  }

  // ── PATCH /api/v1/notifications/:id/accuse ───────────────────────────────

  @Patch(':id/accuse')
  @ApiOperation({
    summary: 'Accuser la prise de connaissance d’une notification (idempotent)',
    description: 'Marque aussi la notification comme lue si elle ne l’était pas.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: NotificationResponseDto })
  @ApiResponse({ status: 404, description: 'Notification introuvable' })
  acknowledge(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<NotificationResponseDto> {
    return this.notificationsService.acknowledge(id, user.id);
  }
}
