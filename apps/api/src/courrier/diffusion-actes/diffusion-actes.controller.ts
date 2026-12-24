import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { PaginationDto } from '../../common/dto/pagination.dto';
import {
  DiffusionResponseDto,
  ListAccusesQueryDto,
  ListDiffusionsQueryDto,
  PaginatedAccusesResponseDto,
  PaginatedDiffusionsResponseDto,
} from '../../notifications/diffusions/dto/diffusions.dto';
import { EcritureCourrierGuard, LectureCourrierGuard } from '../courrier.guards';
import { ActeRecuDetailDto, DiffuserActeDto, PaginatedActesRecusResponseDto } from './diffusion-actes.dto';
import { DiffusionActesService } from './diffusion-actes.service';

/**
 * Diffusion des actes de la DG (chantier C-02), côté Secrétariat central :
 * mêmes rôles configurables que les registres (C-01).
 */
@ApiTags('Secrétariat central — Diffusion des actes')
@ApiBearerAuth('JWT')
@Roles()
@ApiResponse({ status: 403, description: 'Rôle non autorisé' })
@Controller({ path: 'courriers/:id/diffusions', version: '1' })
export class DiffusionActesController {
  constructor(private readonly actes: DiffusionActesService) {}

  @Post()
  @UseGuards(EcritureCourrierGuard)
  @ApiOperation({
    summary: 'Diffuser un acte de la DG à un rôle, un département ou une section, avec accusé',
    description:
      'Une notification (catégorie COURRIER, accusé demandé) par compte actif de la cible, émetteur exclu ; ' +
      'le destinataire lit l’acte et ses scans par GET /actes-recus/:id.',
  })
  @ApiParam({ name: 'id', format: 'uuid', description: 'Identifiant de l’acte (registre ACTE)' })
  @ApiBody({ type: DiffuserActeDto })
  @ApiResponse({ status: 201, type: DiffusionResponseDto })
  @ApiResponse({ status: 404, description: 'Acte, rôle, département ou section introuvable' })
  @ApiResponse({ status: 409, description: 'Acte annulé' })
  @ApiResponse({
    status: 422,
    description: 'Pas un acte, aucun scan joint, aucun destinataire, plafond dépassé ou section fermée',
  })
  diffuser(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DiffuserActeDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<DiffusionResponseDto> {
    return this.actes.diffuser(id, dto, user);
  }

  @Get()
  @UseGuards(LectureCourrierGuard)
  @ApiOperation({ summary: 'Diffusions d’un acte, avec compteurs de lecture et d’accusé' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: PaginatedDiffusionsResponseDto })
  lister(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: ListDiffusionsQueryDto,
  ): Promise<PaginatedDiffusionsResponseDto> {
    return this.actes.lister(id, query);
  }

  @Get(':diffusionId/accuses')
  @UseGuards(LectureCourrierGuard)
  @ApiOperation({ summary: 'Tableau des accusés d’une diffusion de l’acte (consultation journalisée)' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiParam({ name: 'diffusionId', format: 'uuid' })
  @ApiResponse({ status: 200, type: PaginatedAccusesResponseDto })
  @ApiResponse({ status: 404, description: 'Acte ou diffusion introuvable' })
  accuses(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('diffusionId', ParseUUIDPipe) diffusionId: string,
    @Query() query: ListAccusesQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<PaginatedAccusesResponseDto> {
    return this.actes.accuses(id, diffusionId, query, user);
  }
}

/**
 * Actes reçus (chantier C-02) : ouvert à tout compte authentifié, chacun ne
 * voyant que les actes qui lui ont été diffusés (404 sinon).
 */
@ApiTags('Secrétariat central — Diffusion des actes')
@ApiBearerAuth('JWT')
@Controller({ path: 'actes-recus', version: '1' })
export class ActesRecusController {
  constructor(private readonly actes: DiffusionActesService) {}

  @Get()
  @ApiOperation({ summary: 'Mes actes reçus, avec lecture et accusé (une ligne par réception)' })
  @ApiResponse({ status: 200, type: PaginatedActesRecusResponseDto })
  lister(
    @Query() query: PaginationDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<PaginatedActesRecusResponseDto> {
    return this.actes.actesRecus(query, user);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Un acte reçu, ses scans et mes réceptions' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: ActeRecuDetailDto })
  @ApiResponse({ status: 404, description: 'Acte introuvable ou non reçu' })
  detail(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<ActeRecuDetailDto> {
    return this.actes.acteRecu(id, user);
  }
}
