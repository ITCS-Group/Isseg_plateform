import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../auth/interfaces/auth.interfaces';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { PaginationDto } from '../common/dto/pagination.dto';
import {
  AjouterPieceTravauxDto,
  AnnulerTravauxDto,
  CloturerTravauxDto,
  ConstaterTravauxDto,
  DeciderDevisDto,
  DemandeTravauxDetailDto,
  DemandeTravauxDto,
  DemarrerTravauxDto,
  ListDemandesTravauxQueryDto,
  PaginatedDemandesTravauxDto,
  PaginatedDevisAValiderDto,
  PieceTravauxDto,
  RapportTravauxDto,
  SignalerTravauxDto,
  SoumettreDevisDto,
} from './dto/travaux.dto';
import { TraitementTravauxGuard, ValidationTravauxGuard } from './travaux.guards';
import { TravauxService } from './travaux.service';

/**
 * Demandes de travaux — maintenance des bâtiments (chantier MB-01). Rôles de
 * traitement et de validation configurables (`TRAVAUX_ROLES_*`) : gardes
 * dédiées. Routes de signalement et de lecture ouvertes à tout compte
 * authentifié, le service restreignant au personnel et à ses demandes.
 */
@ApiTags('Maintenance — Demandes de travaux')
@ApiBearerAuth('JWT')
@ApiResponse({ status: 403, description: 'Rôle non autorisé' })
@Controller({ path: 'demandes-travaux', version: '1' })
export class TravauxController {
  constructor(private readonly travaux: TravauxService) {}

  @Post()
  @ApiOperation({
    summary: 'Signaler des travaux (personnel, ou accueil pour un appel)',
    description:
      'Fiche du personnel active ou rôle de traitement requis ; le chargé des travaux est notifié.',
  })
  @ApiBody({ type: SignalerTravauxDto })
  @ApiResponse({ status: 201, type: DemandeTravauxDto })
  @ApiResponse({ status: 404, description: 'Local introuvable' })
  signaler(
    @Body() dto: SignalerTravauxDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<DemandeTravauxDto> {
    return this.travaux.signaler(dto, user);
  }

  @Get()
  @ApiOperation({
    summary: 'Demandes de travaux (toutes pour les lecteurs, ses signalements sinon) ; registre par local',
  })
  @ApiResponse({ status: 200, type: PaginatedDemandesTravauxDto })
  lister(
    @Query() query: ListDemandesTravauxQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<PaginatedDemandesTravauxDto> {
    return this.travaux.lister(query, user);
  }

  @Get('devis-a-valider')
  @UseGuards(ValidationTravauxGuard)
  @ApiOperation({ summary: 'Devis en attente de validation (DAF ou suppléant)' })
  @ApiResponse({ status: 200, type: PaginatedDevisAValiderDto })
  devisAValider(@Query() query: PaginationDto): Promise<PaginatedDevisAValiderDto> {
    return this.travaux.devisAValider(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Détail : devis et pièces pour les lecteurs, photos seulement pour le signalant' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: DemandeTravauxDetailDto })
  @ApiResponse({ status: 404, description: 'Demande introuvable' })
  detail(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<DemandeTravauxDetailDto> {
    return this.travaux.detail(id, user);
  }

  @Post(':id/constat')
  @HttpCode(200)
  @UseGuards(TraitementTravauxGuard)
  @ApiOperation({ summary: 'Constat du chargé des travaux (SIGNALEE → CONSTATEE)' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: ConstaterTravauxDto })
  @ApiResponse({ status: 200, type: DemandeTravauxDto })
  @ApiResponse({ status: 409, description: 'État incompatible ou demande modifiée entre-temps' })
  constater(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ConstaterTravauxDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<DemandeTravauxDto> {
    return this.travaux.constater(id, dto, user);
  }

  @Post(':id/devis')
  @UseGuards(TraitementTravauxGuard)
  @ApiOperation({
    summary: 'Soumettre un devis en lignes (CONSTATEE → DEVIS_A_VALIDER, ou DEVIS_VALIDE sous le seuil)',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: SoumettreDevisDto })
  @ApiResponse({ status: 201, type: DemandeTravauxDetailDto })
  soumettreDevis(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SoumettreDevisDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<DemandeTravauxDetailDto> {
    return this.travaux.soumettreDevis(id, dto, user);
  }

  @Post(':id/devis/:devisId/decision')
  @HttpCode(200)
  @UseGuards(ValidationTravauxGuard)
  @ApiOperation({ summary: 'Valider ou refuser un devis (motif obligatoire pour un refus)' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiParam({ name: 'devisId', format: 'uuid' })
  @ApiBody({ type: DeciderDevisDto })
  @ApiResponse({ status: 200, type: DemandeTravauxDetailDto })
  @ApiResponse({ status: 403, description: 'Auteur du devis ou signalant de la demande' })
  deciderDevis(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('devisId', ParseUUIDPipe) devisId: string,
    @Body() dto: DeciderDevisDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<DemandeTravauxDetailDto> {
    return this.travaux.deciderDevis(id, devisId, dto, user);
  }

  @Post(':id/execution')
  @HttpCode(200)
  @UseGuards(TraitementTravauxGuard)
  @ApiOperation({ summary: 'Démarrer l’exécution et affecter les ouvriers (DEVIS_VALIDE → EN_EXECUTION)' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: DemarrerTravauxDto })
  @ApiResponse({ status: 200, type: DemandeTravauxDto })
  demarrer(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DemarrerTravauxDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<DemandeTravauxDto> {
    return this.travaux.demarrer(id, dto, user);
  }

  @Post(':id/rapport')
  @HttpCode(200)
  @UseGuards(TraitementTravauxGuard)
  @ApiOperation({ summary: 'Rapport d’intervention obligatoire (EN_EXECUTION → TERMINEE)' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: RapportTravauxDto })
  @ApiResponse({ status: 200, type: DemandeTravauxDto })
  terminer(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RapportTravauxDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<DemandeTravauxDto> {
    return this.travaux.terminer(id, dto, user);
  }

  @Post(':id/cloture')
  @HttpCode(200)
  @UseGuards(TraitementTravauxGuard)
  @ApiOperation({ summary: 'Clore après facture et reçu (TERMINEE → CLOTUREE)' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: CloturerTravauxDto })
  @ApiResponse({ status: 200, type: DemandeTravauxDto })
  @ApiResponse({ status: 422, description: 'Facture ou reçu manquant' })
  cloturer(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CloturerTravauxDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<DemandeTravauxDto> {
    return this.travaux.cloturer(id, dto, user);
  }

  @Post(':id/annulation')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Annuler avant l’exécution (chargé des travaux, ou signalant avant le constat)',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: AnnulerTravauxDto })
  @ApiResponse({ status: 200, type: DemandeTravauxDto })
  annuler(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AnnulerTravauxDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<DemandeTravauxDto> {
    return this.travaux.annuler(id, dto, user);
  }

  @Post(':id/pieces')
  @ApiOperation({
    summary: 'Joindre une pièce déposée par POST /fichiers (entity=DemandeTravaux, entityId=identifiant)',
    description: 'Le chargé des travaux joint tout type de pièce ; le signalant, des photos.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: AjouterPieceTravauxDto })
  @ApiResponse({ status: 201, type: PieceTravauxDto })
  ajouterPiece(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AjouterPieceTravauxDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<PieceTravauxDto> {
    return this.travaux.ajouterPiece(id, dto, user);
  }
}
