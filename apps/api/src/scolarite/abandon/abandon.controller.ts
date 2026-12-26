import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { DemandeRepriseGuard, LectureAbandonGuard } from './abandon.guards';
import { AbandonService } from './abandon.service';
import { AbandonListResponseDto } from './dto/abandon-list.response.dto';
import { AbandonDetailDto, AbandonResponseDto } from './dto/abandon.response.dto';
import { QueryAbandonDto } from './dto/query-abandon.dto';
import { SignalerAbandonDto } from './dto/signaler-abandon.dto';

/**
 * Contrôleur MINCE d'exposition du workflow Abandon.
 *
 * HTTP → JwtAuthGuard (401) → RolesGuard (403) → ValidationPipe/ParseUUIDPipe (400)
 *      → @CurrentUser('id') → AbandonService.
 *
 * Aucune logique métier ici : la machine à états et les règles restent dans
 * le service. `actorId` provient EXCLUSIVEMENT du JWT (jamais du body).
 *
 * Reprise (S-07) : la demande lance le circuit `REPRISE_COURS` (C-04) ; la
 * décision se prend dans le circuit (`POST /circuits/instances/:id/decisions`),
 * plus par une route de ce contrôleur (ancienne `decider-reprise` retirée).
 */
@ApiTags('Abandons')
@ApiBearerAuth('JWT')
@ApiResponse({ status: 401, description: 'Non authentifié (JWT absent ou invalide)' })
@ApiResponse({ status: 403, description: 'Rôle insuffisant' })
@ApiResponse({ status: 400, description: 'DTO invalide ou identifiant non-UUID' })
@Controller({ path: 'abandons', version: '1' })
export class AbandonController {
  constructor(private readonly abandonService: AbandonService) {}

  @Get()
  @Roles('SCOLARITE', 'ADMIN')
  @ApiOperation({ summary: 'Lister les abandons (paginé ; filtres statut, étudiant, année et recherche)' })
  @ApiResponse({ status: 200, type: AbandonListResponseDto })
  findAll(
    @Query() query: QueryAbandonDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<AbandonListResponseDto> {
    return this.abandonService.findAll(query, user);
  }

  @Get('miens')
  @Roles('ETUDIANT')
  @ApiOperation({ summary: 'Abandons constatés pour l’étudiant connecté (paginé)' })
  @ApiResponse({ status: 200, type: AbandonListResponseDto })
  @ApiResponse({ status: 404, description: 'Aucune fiche étudiant pour ce compte' })
  miens(
    @Query() query: QueryAbandonDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<AbandonListResponseDto> {
    return this.abandonService.miens(query, user);
  }

  // ── POST /api/v1/abandons ───────────────────────────────────────────────
  @Post()
  @Roles('SCOLARITE', 'ADMIN')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: "Signaler un abandon (crée en CONSTATE, désactive l'inscription correspondante)" })
  @ApiBody({ type: SignalerAbandonDto })
  @ApiResponse({ status: 201, type: AbandonResponseDto })
  @ApiResponse({ status: 404, description: 'Inscription introuvable pour cet étudiant/cette année' })
  @ApiResponse({ status: 409, description: 'Abandon déjà déclaré pour cet étudiant sur cette année' })
  signaler(@Body() dto: SignalerAbandonDto, @CurrentUser('id') actorId: string): Promise<AbandonResponseDto> {
    return this.abandonService.signaler(dto, actorId);
  }

  @Get(':id')
  @Roles()
  @UseGuards(LectureAbandonGuard)
  @ApiOperation({
    summary:
      'Récupérer un abandon par UUID (l’étudiant ne voit que le sien), avec sa dernière instance de circuit',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: AbandonDetailDto })
  @ApiResponse({ status: 404, description: 'Abandon introuvable' })
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<AbandonDetailDto> {
    return this.abandonService.findOne(id, user);
  }

  // ── POST /api/v1/abandons/:id/demander-reprise ────────────────────────────
  @Post(':id/demander-reprise')
  @Roles()
  @UseGuards(DemandeRepriseGuard)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Demander la reprise (CONSTATE → REPRISE_DEMANDEE, ou recours après refus) : lance le circuit REPRISE_COURS',
  })
  @ApiParam({ name: 'id', format: 'uuid', description: "UUID de l'abandon" })
  @ApiResponse({ status: 200, type: AbandonResponseDto })
  @ApiResponse({ status: 404, description: 'Abandon introuvable (ou abandon d’un autre étudiant)' })
  @ApiResponse({ status: 409, description: 'Conflit de concurrence, ou circuit déjà en cours' })
  @ApiResponse({ status: 422, description: 'Transition métier interdite, ou section fermée' })
  demanderReprise(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<AbandonResponseDto> {
    return this.abandonService.demanderReprise(id, user);
  }
}
