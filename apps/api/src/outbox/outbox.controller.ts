import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { ListOutboxQueryDto } from './dto/list-outbox-query.dto';
import {
  OutboxEventResponseDto,
  PaginatedOutboxEventResponseDto,
} from './dto/outbox-event.response.dto';
import { OutboxAdminService } from './outbox-admin.service';
import { ROLE_ADMIN_OUTBOX } from './outbox.roles';

/**
 * Suivi du relais d'outbox (chantier B-05a). Toutes les routes sont
 * réservées à `ADMIN`.
 */
@ApiTags("Outbox (relais d'événements)")
@ApiBearerAuth('JWT')
@Roles(ROLE_ADMIN_OUTBOX)
@Controller({ path: 'outbox', version: '1' })
export class OutboxController {
  constructor(private readonly outboxAdmin: OutboxAdminService) {}

  // ── GET /api/v1/outbox ───────────────────────────────────────────────────

  @Get()
  @ApiOperation({
    summary: "Lister les événements d'outbox (paginé, plus récents d'abord)",
    description: 'Filtrable par statut et par type. Le payload n\'est jamais renvoyé.',
  })
  @ApiResponse({ status: 200, type: PaginatedOutboxEventResponseDto })
  @ApiResponse({ status: 403, description: 'Rôle ADMIN requis' })
  findAll(@Query() query: ListOutboxQueryDto): Promise<PaginatedOutboxEventResponseDto> {
    return this.outboxAdmin.findAll(query);
  }

  // ── POST /api/v1/outbox/:id/relancer ─────────────────────────────────────

  @Post(':id/relancer')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Relancer un événement en échec',
    description:
      'Remet un événement FAILED en PENDING, avec un compteur de tentatives remis à zéro. ' +
      'Seul moyen de rejouer un événement non réessayable (finance, notes). Journalisé (UPDATE).',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: OutboxEventResponseDto })
  @ApiResponse({ status: 403, description: 'Rôle ADMIN requis' })
  @ApiResponse({ status: 404, description: 'Événement introuvable' })
  @ApiResponse({ status: 409, description: "L'événement n'est pas en FAILED" })
  relancer(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') actorId: string,
  ): Promise<OutboxEventResponseDto> {
    return this.outboxAdmin.relancer(id, actorId);
  }
}
