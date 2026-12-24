import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import {
  ConstaterPieceDto,
  CreerPieceRequiseDto,
  ListPiecesRequisesQueryDto,
  ModifierPieceRequiseDto,
  PaginatedPiecesRequisesResponseDto,
  PieceDossierDto,
  PieceRequiseResponseDto,
  PiecesDossierResponseDto,
  RetirerPieceDto,
} from './dto/pieces-requises.dto';
import { PiecesDossierService } from './pieces-dossier.service';
import { PiecesRequisesService } from './pieces-requises.service';

/** Référentiel des pièces requises par type de dossier (chantier S-03). */
@ApiTags('Scolarité — Pièces requises')
@ApiBearerAuth('JWT')
@Roles('SCOLARITE', 'ADMIN')
@ApiResponse({ status: 403, description: 'Réservé à SCOLARITE et ADMIN' })
@Controller({ path: 'pieces-requises', version: '1' })
export class PiecesRequisesController {
  constructor(private readonly pieces: PiecesRequisesService) {}

  @Get()
  @ApiOperation({ summary: 'Lister les pièces requises (filtres type de dossier, actives)' })
  @ApiResponse({ status: 200, type: PaginatedPiecesRequisesResponseDto })
  lister(@Query() query: ListPiecesRequisesQueryDto): Promise<PaginatedPiecesRequisesResponseDto> {
    return this.pieces.lister(query);
  }

  @Post()
  @ApiOperation({
    summary: 'Ajouter une pièce requise pour un type de dossier (et éventuellement une filière)',
  })
  @ApiBody({ type: CreerPieceRequiseDto })
  @ApiResponse({ status: 201, type: PieceRequiseResponseDto })
  @ApiResponse({ status: 404, description: 'Filière introuvable' })
  @ApiResponse({ status: 409, description: 'Code déjà utilisé pour ce type de dossier' })
  creer(
    @Body() dto: CreerPieceRequiseDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<PieceRequiseResponseDto> {
    return this.pieces.creer(dto, user.id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Modifier ou désactiver une pièce requise (jamais supprimée)' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: ModifierPieceRequiseDto })
  @ApiResponse({ status: 200, type: PieceRequiseResponseDto })
  @ApiResponse({ status: 404, description: 'Pièce requise introuvable' })
  modifier(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ModifierPieceRequiseDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<PieceRequiseResponseDto> {
    return this.pieces.modifier(id, dto, user.id);
  }
}

/** Pièces constatées sur un dossier d'inscription (chantier S-03). */
@ApiTags('Scolarité — Pièces requises')
@ApiBearerAuth('JWT')
@Roles('SCOLARITE', 'ADMIN')
@ApiResponse({ status: 403, description: 'Réservé à SCOLARITE et ADMIN' })
@Controller({ path: 'dossiers-inscription/:id/pieces', version: '1' })
export class PiecesDossierController {
  constructor(private readonly pieces: PiecesDossierService) {}

  @Get()
  @ApiOperation({ summary: 'Liste de contrôle des pièces du dossier (complétude, constats, historique)' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: PiecesDossierResponseDto })
  @ApiResponse({ status: 404, description: 'Dossier introuvable' })
  lister(@Param('id', ParseUUIDPipe) id: string): Promise<PiecesDossierResponseDto> {
    return this.pieces.lister(id);
  }

  @Post()
  @ApiOperation({
    summary: 'Constater une pièce fournie (scan déposé par POST /fichiers si la pièce l’exige)',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: ConstaterPieceDto })
  @ApiResponse({ status: 201, type: PieceDossierDto })
  @ApiResponse({ status: 404, description: 'Dossier, pièce requise ou fichier introuvable' })
  @ApiResponse({
    status: 409,
    description: 'Dossier inscrit ou rejeté, pièce déjà constatée, fichier déjà rattaché',
  })
  @ApiResponse({
    status: 422,
    description: 'Pièce non requise pour ce dossier, scan manquant ou mal rattaché',
  })
  constater(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ConstaterPieceDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<PieceDossierDto> {
    return this.pieces.constater(id, dto, user);
  }

  @Post(':pieceId/retrait')
  @HttpCode(200)
  @ApiOperation({ summary: 'Retirer une pièce constatée (motif obligatoire, constat conservé)' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiParam({ name: 'pieceId', format: 'uuid' })
  @ApiBody({ type: RetirerPieceDto })
  @ApiResponse({ status: 200, type: PieceDossierDto })
  @ApiResponse({ status: 404, description: 'Dossier ou pièce introuvable' })
  @ApiResponse({ status: 409, description: 'Dossier inscrit ou rejeté, ou pièce déjà retirée' })
  retirer(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('pieceId', ParseUUIDPipe) pieceId: string,
    @Body() dto: RetirerPieceDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<PieceDossierDto> {
    return this.pieces.retirer(id, pieceId, dto, user);
  }
}
