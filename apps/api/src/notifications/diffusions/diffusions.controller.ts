import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { QuotaRequetes } from '../../limitation/quota.decorator';
import { EmetteurDiffusionGuard } from './diffusions.guards';
import { DiffusionsService } from './diffusions.service';
import {
  DiffusionResponseDto,
  EmettreDiffusionDto,
  ListAccusesQueryDto,
  ListCiblesQueryDto,
  ListDiffusionsQueryDto,
  PaginatedAccusesResponseDto,
  PaginatedCiblesResponseDto,
  PaginatedDiffusionsResponseDto,
} from './dto/diffusions.dto';

/**
 * Diffusions ciblées (chantier B-07) : notifier un rôle, un département ou
 * une section, puis suivre lectures et accusés. Rôles configurables
 * (`DIFFUSION_ROLES_EMETTEURS`) et rôles à périmètre, ces derniers limités à
 * leur département ou leur section : garde dédiée, `@Roles()` vide.
 */
@ApiTags('Notifications — Diffusions ciblées')
@ApiBearerAuth('JWT')
@Roles()
@UseGuards(EmetteurDiffusionGuard)
@ApiResponse({ status: 403, description: 'Rôle non émetteur, ou cible hors périmètre' })
@Controller({ path: 'diffusions', version: '1' })
export class DiffusionsController {
  constructor(private readonly diffusions: DiffusionsService) {}

  @Post()
  @QuotaRequetes('sensible')
  @ApiOperation({
    summary: 'Diffuser une annonce à un rôle, un département ou une section',
    description:
      'Une notification (catégorie ANNONCE) par compte actif de la cible, émetteur exclu ; ' +
      'destinataires figés à l’envoi ; accusé de prise de connaissance demandé par défaut.',
  })
  @ApiBody({ type: EmettreDiffusionDto })
  @ApiResponse({ status: 201, type: DiffusionResponseDto })
  @ApiResponse({ status: 404, description: 'Rôle, département ou section introuvable' })
  @ApiResponse({ status: 422, description: 'Aucun destinataire, plafond dépassé ou section fermée' })
  emettre(
    @Body() dto: EmettreDiffusionDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<DiffusionResponseDto> {
    return this.diffusions.emettre(dto, user);
  }

  @Get()
  @ApiOperation({ summary: 'Mes diffusions (toutes pour ADMIN), avec compteurs de lecture et d’accusé' })
  @ApiResponse({ status: 200, type: PaginatedDiffusionsResponseDto })
  lister(
    @Query() query: ListDiffusionsQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<PaginatedDiffusionsResponseDto> {
    return this.diffusions.lister(query, user);
  }

  @Get('cibles')
  @ApiOperation({
    summary: 'Rôles, départements ou sections que je peux viser',
    description: 'Un rôle à périmètre ne reçoit que ses départements et sections, et aucun rôle.',
  })
  @ApiResponse({ status: 200, type: PaginatedCiblesResponseDto })
  cibles(
    @Query() query: ListCiblesQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<PaginatedCiblesResponseDto> {
    return this.diffusions.cibles(query, user);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Détail d’une diffusion et compteurs (émetteur ou ADMIN)' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: DiffusionResponseDto })
  @ApiResponse({ status: 404, description: 'Diffusion introuvable' })
  detail(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<DiffusionResponseDto> {
    return this.diffusions.detail(id, user);
  }

  @Get(':id/accuses')
  @ApiOperation({
    summary: 'Tableau des accusés : destinataires, lecture et accusé (consultation journalisée)',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: PaginatedAccusesResponseDto })
  @ApiResponse({ status: 404, description: 'Diffusion introuvable' })
  accuses(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: ListAccusesQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<PaginatedAccusesResponseDto> {
    return this.diffusions.accuses(id, query, user);
  }
}
