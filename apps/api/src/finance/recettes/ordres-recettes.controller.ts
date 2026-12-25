import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { JournaliserConsultations } from '../../common/audit/journaliser-consultations.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import {
  AjouterPieceOrdreRecettesDto,
  AnnulerOrdreRecettesDto,
  CreerOrdreRecettesDto,
  ListOrdresRecettesQueryDto,
  ModifierOrdreRecettesDto,
  OrdreRecettesDetailDto,
  OrdreRecettesResponseDto,
  PaginatedOrdresRecettesResponseDto,
  PieceOrdreRecettesDto,
  RecouvrerOrdreRecettesDto,
  VersionOrdreRecettesDto,
} from './dto/ordres-recettes.dto';
import { OrdresRecettesService } from './ordres-recettes.service';
import {
  LectureRecettesGuard,
  PiecesRecettesGuard,
  RecouvrementRecettesGuard,
  SaisieRecettesGuard,
} from './recettes.guards';

/**
 * Ordre de recettes (chantier F-05) : brouillon → émis (signataires
 * notifiés) → recouvré, ou annulé avec motif. Rôles configurables
 * (`RECETTES_ROLES_*`) : gardes dédiées, `@Roles()` vide.
 */
@ApiTags('Finance — Ordres de recettes')
@ApiBearerAuth('JWT')
@Roles()
@ApiResponse({ status: 403, description: 'Rôle non autorisé ou séparation des rôles' })
@JournaliserConsultations('OrdreRecettes')
@Controller({ path: 'ordres-recettes', version: '1' })
export class OrdresRecettesController {
  constructor(private readonly ordres: OrdresRecettesService) {}

  @Post()
  @UseGuards(SaisieRecettesGuard)
  @ApiOperation({
    summary: 'Saisir un ordre de recettes (brouillon)',
    description:
      'Jamais pour les frais d’inscription ou de réinscription : payés sur parcoursupguinee.org, ' +
      'ils ne sont pas encaissés par l’ISSEG.',
  })
  @ApiBody({ type: CreerOrdreRecettesDto })
  @ApiResponse({ status: 201, type: OrdreRecettesResponseDto })
  @ApiResponse({ status: 409, description: 'Clé d’idempotence déjà utilisée par un autre compte' })
  creer(
    @Body() dto: CreerOrdreRecettesDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<OrdreRecettesResponseDto> {
    return this.ordres.creer(dto, user);
  }

  @Get()
  @UseGuards(LectureRecettesGuard)
  @ApiOperation({ summary: 'Ordres de recettes (filtres, recherche, paginé)' })
  @ApiResponse({ status: 200, type: PaginatedOrdresRecettesResponseDto })
  lister(@Query() query: ListOrdresRecettesQueryDto): Promise<PaginatedOrdresRecettesResponseDto> {
    return this.ordres.lister(query);
  }

  @Get(':id')
  @UseGuards(LectureRecettesGuard)
  @ApiOperation({ summary: 'Détail d’un ordre, ses pièces et son historique' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: OrdreRecettesDetailDto })
  @ApiResponse({ status: 404, description: 'Ordre introuvable' })
  detail(@Param('id', ParseUUIDPipe) id: string): Promise<OrdreRecettesDetailDto> {
    return this.ordres.detail(id);
  }

  @Patch(':id')
  @UseGuards(SaisieRecettesGuard)
  @ApiOperation({ summary: 'Modifier un brouillon (historisé)' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: ModifierOrdreRecettesDto })
  @ApiResponse({ status: 200, type: OrdreRecettesDetailDto })
  @ApiResponse({ status: 409, description: 'Ordre hors brouillon, ou version périmée' })
  modifier(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ModifierOrdreRecettesDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<OrdreRecettesDetailDto> {
    return this.ordres.modifier(id, dto, user);
  }

  @Post(':id/pieces')
  @UseGuards(PiecesRecettesGuard)
  @ApiOperation({
    summary: 'Joindre une pièce déposée par POST /fichiers (entity=OrdreRecettes, entityId=identifiant)',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: AjouterPieceOrdreRecettesDto })
  @ApiResponse({ status: 201, type: PieceOrdreRecettesDto })
  @ApiResponse({ status: 409, description: 'Ordre recouvré ou annulé, ou fichier déjà joint' })
  @ApiResponse({ status: 422, description: 'Fichier non déposé pour cet ordre' })
  ajouterPiece(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AjouterPieceOrdreRecettesDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<PieceOrdreRecettesDto> {
    return this.ordres.ajouterPiece(id, dto, user);
  }

  @Post(':id/emission')
  @HttpCode(200)
  @UseGuards(SaisieRecettesGuard)
  @ApiOperation({ summary: 'Émettre l’ordre : numéro attribué, signataires et agence comptable notifiés' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: VersionOrdreRecettesDto })
  @ApiResponse({ status: 200, type: OrdreRecettesResponseDto })
  @ApiResponse({ status: 409, description: 'Statut, version, ou registre ORDRES_RECETTES absent' })
  emettre(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: VersionOrdreRecettesDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<OrdreRecettesResponseDto> {
    return this.ordres.emettre(id, dto, user);
  }

  @Post(':id/recouvrement')
  @HttpCode(200)
  @UseGuards(RecouvrementRecettesGuard)
  @ApiOperation({ summary: 'Constater le recouvrement d’un ordre émis (agence comptable)' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: RecouvrerOrdreRecettesDto })
  @ApiResponse({ status: 200, type: OrdreRecettesResponseDto })
  @ApiResponse({ status: 409, description: 'Ordre non émis, ou version périmée' })
  recouvrer(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RecouvrerOrdreRecettesDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<OrdreRecettesResponseDto> {
    return this.ordres.recouvrer(id, dto, user);
  }

  @Post(':id/annulation')
  @HttpCode(200)
  @UseGuards(SaisieRecettesGuard)
  @ApiOperation({ summary: 'Annuler un brouillon ou un ordre émis (motif obligatoire)' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: AnnulerOrdreRecettesDto })
  @ApiResponse({ status: 200, type: OrdreRecettesResponseDto })
  @ApiResponse({ status: 409, description: 'Ordre recouvré ou déjà annulé, ou version périmée' })
  annuler(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AnnulerOrdreRecettesDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<OrdreRecettesResponseDto> {
    return this.ordres.annuler(id, dto, user);
  }
}
