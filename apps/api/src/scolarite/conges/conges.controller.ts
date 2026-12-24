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
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { CongesService } from './conges.service';
import { LectureCongeGuard, SaisieCongeGuard } from './conges.guards';
import {
  AjouterPieceCongeDto,
  AnnulerCongeDto,
  CongeDetailDto,
  CreerCongeDto,
  ListCongesQueryDto,
  ModifierCongeDto,
  PaginatedCongesResponseDto,
  PieceCongeDto,
  VersionCongeDto,
} from './dto/conges.dto';

/**
 * Congés académiques (chantier S-06). Rôles configurables (`CONGE_ROLES_*`) :
 * gardes dédiées, `@Roles()` vide. La décision (avis de la Scolarité, décision
 * du DG) se prend par `POST /circuits/instances/:id/decisions` (C-04).
 */
@ApiTags('Scolarité — Congés académiques')
@ApiBearerAuth('JWT')
@Roles()
@ApiResponse({ status: 403, description: 'Rôle non autorisé' })
@Controller({ path: 'conges-academiques', version: '1' })
export class CongesController {
  constructor(private readonly conges: CongesService) {}

  @Post()
  @UseGuards(SaisieCongeGuard)
  @ApiOperation({ summary: 'Constituer une demande de congé (brouillon) pour un étudiant inscrit' })
  @ApiBody({ type: CreerCongeDto })
  @ApiResponse({ status: 201, type: CongeDetailDto })
  @ApiResponse({ status: 400, description: 'Motif inconnu ou dates incohérentes' })
  @ApiResponse({ status: 404, description: 'Matricule inconnu' })
  @ApiResponse({ status: 409, description: 'Demande déjà en cours, ou chevauchement avec un congé accordé' })
  @ApiResponse({ status: 422, description: 'Aucune inscription active, ou durée supérieure au maximum' })
  creer(@Body() dto: CreerCongeDto, @CurrentUser() user: AuthenticatedUser): Promise<CongeDetailDto> {
    return this.conges.creer(dto, user);
  }

  @Get()
  @UseGuards(LectureCongeGuard)
  @ApiOperation({ summary: 'Demandes de congé (filtres statut, étudiant, année, recherche ; paginé)' })
  @ApiResponse({ status: 200, type: PaginatedCongesResponseDto })
  lister(@Query() query: ListCongesQueryDto): Promise<PaginatedCongesResponseDto> {
    return this.conges.lister(query);
  }

  @Get('miens')
  @Roles('ETUDIANT')
  @ApiOperation({ summary: 'Demandes de congé de l’étudiant connecté (hors brouillons)' })
  @ApiResponse({ status: 200, type: PaginatedCongesResponseDto })
  miens(
    @Query() query: ListCongesQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<PaginatedCongesResponseDto> {
    return this.conges.miens(query, user);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Détail d’une demande : pièces et étape du circuit',
    description: 'Rôles de lecture, ou l’étudiant concerné (hors brouillon) ; 404 pour tout autre compte.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: CongeDetailDto })
  detail(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<CongeDetailDto> {
    return this.conges.detail(id, user);
  }

  @Patch(':id')
  @UseGuards(SaisieCongeGuard)
  @ApiOperation({ summary: 'Modifier un brouillon (motif, exposé, période)' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: ModifierCongeDto })
  @ApiResponse({ status: 200, type: CongeDetailDto })
  @ApiResponse({ status: 409, description: 'Demande soumise ou modifiée entre-temps, ou chevauchement' })
  modifier(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ModifierCongeDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<CongeDetailDto> {
    return this.conges.modifier(id, dto, user);
  }

  @Post(':id/pieces')
  @UseGuards(SaisieCongeGuard)
  @ApiOperation({
    summary: 'Joindre une pièce déposée par POST /fichiers (entity=CongeAcademique, entityId=id)',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: AjouterPieceCongeDto })
  @ApiResponse({ status: 201, type: PieceCongeDto })
  @ApiResponse({ status: 409, description: 'Demande close ou fichier déjà joint' })
  @ApiResponse({ status: 422, description: 'Fichier déposé pour un autre objet' })
  ajouterPiece(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AjouterPieceCongeDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<PieceCongeDto> {
    return this.conges.ajouterPiece(id, dto, user);
  }

  @Post(':id/soumission')
  @HttpCode(200)
  @UseGuards(SaisieCongeGuard)
  @ApiOperation({ summary: 'Soumettre la demande : lance le circuit (avis de la Scolarité, décision du DG)' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: VersionCongeDto })
  @ApiResponse({ status: 200, type: CongeDetailDto })
  @ApiResponse({ status: 409, description: 'Déjà soumise, modifiée entre-temps, ou chevauchement' })
  @ApiResponse({ status: 422, description: 'Pièce manquante, motif retiré ou durée excessive' })
  soumettre(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: VersionCongeDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<CongeDetailDto> {
    return this.conges.soumettre(id, dto, user);
  }

  @Post(':id/annulation')
  @HttpCode(200)
  @UseGuards(SaisieCongeGuard)
  @ApiOperation({
    summary: 'Annuler une demande (motif obligatoire)',
    description:
      'Brouillon : par un rôle de saisie. En instruction : par le compte qui l’a soumise (annulation du circuit).',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: AnnulerCongeDto })
  @ApiResponse({ status: 200, type: CongeDetailDto })
  @ApiResponse({ status: 409, description: 'Demande close ou modifiée entre-temps' })
  annuler(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AnnulerCongeDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<CongeDetailDto> {
    return this.conges.annuler(id, dto, user);
  }
}
