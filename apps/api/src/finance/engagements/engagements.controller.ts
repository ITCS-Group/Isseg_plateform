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
  AjouterPieceEngagementDto,
  AnnulerEngagementDto,
  CreerEngagementDto,
  DeciderEngagementDto,
  EngagementDetailDto,
  EngagementResponseDto,
  ListEngagementsQueryDto,
  ModifierEngagementDto,
  PaginatedEngagementsResponseDto,
  PieceEngagementDto,
  RattacherPieceEngagementDto,
  VersionEngagementDto,
} from './dto/engagements.dto';
import {
  ConstitutionEngagementGuard,
  DecisionEngagementGuard,
  LectureEngagementGuard,
} from './engagements.guards';
import { EngagementsService } from './engagements.service';

/**
 * Engagement de dépense (chantier F-02) : DAF → contrôle financier →
 * Direction → agence comptable. Rôles configurables (`ENGAGEMENT_ROLES_*`) :
 * gardes dédiées, `@Roles()` vide.
 */
@ApiTags('Finance — Engagements de dépense')
@ApiBearerAuth('JWT')
@Roles()
@ApiResponse({ status: 403, description: 'Rôle non autorisé ou séparation des rôles' })
@JournaliserConsultations('EngagementDepense')
@Controller({ path: 'engagements-depense', version: '1' })
export class EngagementsController {
  constructor(private readonly engagements: EngagementsService) {}

  @Post()
  @UseGuards(ConstitutionEngagementGuard)
  @ApiOperation({ summary: 'Constituer un dossier d’engagement (brouillon)' })
  @ApiBody({ type: CreerEngagementDto })
  @ApiResponse({ status: 201, type: EngagementResponseDto })
  @ApiResponse({ status: 409, description: 'Clé d’idempotence déjà utilisée par un autre compte' })
  creer(
    @Body() dto: CreerEngagementDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<EngagementResponseDto> {
    return this.engagements.creer(dto, user);
  }

  @Get()
  @UseGuards(LectureEngagementGuard)
  @ApiOperation({ summary: 'Dossiers d’engagement (filtres, à traiter, recherche, paginé)' })
  @ApiResponse({ status: 200, type: PaginatedEngagementsResponseDto })
  lister(
    @Query() query: ListEngagementsQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<PaginatedEngagementsResponseDto> {
    return this.engagements.lister(query, user);
  }

  @Get(':id')
  @UseGuards(LectureEngagementGuard)
  @ApiOperation({ summary: 'Détail d’un dossier, ses pièces et son historique' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: EngagementDetailDto })
  @ApiResponse({ status: 404, description: 'Engagement introuvable' })
  detail(@Param('id', ParseUUIDPipe) id: string): Promise<EngagementDetailDto> {
    return this.engagements.detail(id);
  }

  @Patch(':id')
  @UseGuards(ConstitutionEngagementGuard)
  @ApiOperation({ summary: 'Modifier un brouillon ou un dossier rejeté (historisé)' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: ModifierEngagementDto })
  @ApiResponse({ status: 200, type: EngagementDetailDto })
  @ApiResponse({ status: 409, description: 'Statut ne permettant pas la modification, ou version périmée' })
  modifier(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ModifierEngagementDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<EngagementDetailDto> {
    return this.engagements.modifier(id, dto, user);
  }

  @Post(':id/pieces')
  @UseGuards(ConstitutionEngagementGuard)
  @ApiOperation({
    summary: 'Joindre une pièce déposée par POST /fichiers (entity=EngagementDepense, entityId=identifiant)',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: AjouterPieceEngagementDto })
  @ApiResponse({ status: 201, type: PieceEngagementDto })
  @ApiResponse({ status: 409, description: 'Dossier hors brouillon ou rejet, ou fichier déjà joint' })
  @ApiResponse({
    status: 422,
    description: 'Fichier non déposé pour ce dossier, ou pièce exigée étrangère au type du dossier',
  })
  ajouterPiece(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AjouterPieceEngagementDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<PieceEngagementDto> {
    return this.engagements.ajouterPiece(id, dto, user);
  }

  @Patch(':id/pieces/:fichierId')
  @UseGuards(ConstitutionEngagementGuard)
  @ApiOperation({
    summary: 'Rattacher une pièce jointe à une pièce exigée du type de dépense (null : complémentaire)',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiParam({ name: 'fichierId', format: 'uuid' })
  @ApiBody({ type: RattacherPieceEngagementDto })
  @ApiResponse({ status: 200, type: EngagementDetailDto })
  @ApiResponse({ status: 409, description: 'Dossier hors brouillon ou rejet, ou version périmée' })
  @ApiResponse({ status: 422, description: 'Pièce exigée étrangère au type du dossier ou désactivée' })
  rattacherPiece(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('fichierId', ParseUUIDPipe) fichierId: string,
    @Body() dto: RattacherPieceEngagementDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<EngagementDetailDto> {
    return this.engagements.rattacherPiece(id, fichierId, dto, user);
  }

  @Post(':id/transmission')
  @HttpCode(200)
  @UseGuards(ConstitutionEngagementGuard)
  @ApiOperation({ summary: 'Transmettre au contrôle financier (numéro attribué à la première transmission)' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: VersionEngagementDto })
  @ApiResponse({ status: 200, type: EngagementResponseDto })
  @ApiResponse({ status: 409, description: 'Statut, version, ou registre ENGAGEMENTS_DEPENSE absent' })
  @ApiResponse({
    status: 422,
    description: 'Aucune pièce, type de dépense absent (si exigé) ou pièces obligatoires du type manquantes',
  })
  transmettre(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: VersionEngagementDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<EngagementResponseDto> {
    return this.engagements.transmettre(id, dto, user);
  }

  @Post(':id/decision')
  @HttpCode(200)
  @UseGuards(DecisionEngagementGuard)
  @ApiOperation({
    summary: 'Viser, signer ou prendre en charge le dossier, ou le rejeter avec motif (étape en cours)',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: DeciderEngagementDto })
  @ApiResponse({ status: 200, type: EngagementResponseDto })
  @ApiResponse({ status: 409, description: 'Aucune décision attendue, ou version périmée' })
  decider(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DeciderEngagementDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<EngagementResponseDto> {
    return this.engagements.decider(id, dto, user);
  }

  @Post(':id/annulation')
  @HttpCode(200)
  @UseGuards(ConstitutionEngagementGuard)
  @ApiOperation({ summary: 'Annuler un brouillon ou un dossier rejeté (motif obligatoire)' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: AnnulerEngagementDto })
  @ApiResponse({ status: 200, type: EngagementResponseDto })
  annuler(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AnnulerEngagementDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<EngagementResponseDto> {
    return this.engagements.annuler(id, dto, user);
  }
}
