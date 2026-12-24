import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../auth/interfaces/auth.interfaces';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import {
  AnnulerCoupureDto,
  AnnulerReleveCarburantDto,
  BilanEnergieDto,
  BilanEnergieQueryDto,
  CoupureCourantDto,
  CreerGroupeElectrogeneDto,
  DeclarerCoupureDto,
  GroupeElectrogeneDto,
  ListCoupuresQueryDto,
  ListGroupesElectrogenesQueryDto,
  ListRelevesCarburantQueryDto,
  ModifierGroupeElectrogeneDto,
  PaginatedCoupuresDto,
  PaginatedGroupesElectrogenesDto,
  PaginatedRelevesCarburantDto,
  ReleveEtGroupeDto,
  SaisirReleveCarburantDto,
  TerminerCoupureDto,
} from './dto/energie.dto';
import { GestionEnergieGuard, LectureEnergieGuard, SaisieEnergieGuard } from './energie.guards';
import { EnergieService } from './energie.service';

/**
 * Groupes électrogènes et relevés de carburant (chantier MB-02). Rôles
 * configurables (`ENERGIE_ROLES_*`) : gardes dédiées.
 */
@ApiTags('Maintenance — Énergie')
@ApiBearerAuth('JWT')
@ApiResponse({ status: 403, description: 'Rôle non autorisé' })
@Controller({ path: 'groupes-electrogenes', version: '1' })
export class GroupesElectrogenesController {
  constructor(private readonly energie: EnergieService) {}

  @Get()
  @UseGuards(LectureEnergieGuard)
  @ApiOperation({ summary: 'Groupes électrogènes, avec niveau courant et état d’alerte' })
  @ApiResponse({ status: 200, type: PaginatedGroupesElectrogenesDto })
  lister(@Query() query: ListGroupesElectrogenesQueryDto): Promise<PaginatedGroupesElectrogenesDto> {
    return this.energie.listerGroupes(query);
  }

  @Post()
  @UseGuards(GestionEnergieGuard)
  @ApiOperation({ summary: 'Enregistrer un groupe électrogène (capacité, seuil d’alerte facultatif)' })
  @ApiBody({ type: CreerGroupeElectrogeneDto })
  @ApiResponse({ status: 201, type: GroupeElectrogeneDto })
  @ApiResponse({ status: 409, description: 'Code déjà utilisé' })
  creer(
    @Body() dto: CreerGroupeElectrogeneDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<GroupeElectrogeneDto> {
    return this.energie.creerGroupe(dto, user);
  }

  @Get(':id')
  @UseGuards(LectureEnergieGuard)
  @ApiOperation({ summary: 'Détail d’un groupe : niveau courant, seuil appliqué, alerte' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: GroupeElectrogeneDto })
  @ApiResponse({ status: 404, description: 'Groupe introuvable' })
  detail(@Param('id', ParseUUIDPipe) id: string): Promise<GroupeElectrogeneDto> {
    return this.energie.detailGroupe(id);
  }

  @Patch(':id')
  @UseGuards(GestionEnergieGuard)
  @ApiOperation({ summary: 'Modifier un groupe (libellé, local, capacité, seuil, mise hors service)' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: ModifierGroupeElectrogeneDto })
  @ApiResponse({ status: 200, type: GroupeElectrogeneDto })
  @ApiResponse({ status: 409, description: 'Version périmée' })
  modifier(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ModifierGroupeElectrogeneDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<GroupeElectrogeneDto> {
    return this.energie.modifierGroupe(id, dto, user);
  }

  @Get(':id/releves')
  @UseGuards(LectureEnergieGuard)
  @ApiOperation({ summary: 'Relevés de carburant du groupe, du plus récent au plus ancien' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: PaginatedRelevesCarburantDto })
  releves(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: ListRelevesCarburantQueryDto,
  ): Promise<PaginatedRelevesCarburantDto> {
    return this.energie.listerReleves(id, query);
  }

  @Post(':id/releves')
  @UseGuards(SaisieEnergieGuard)
  @ApiOperation({
    summary: 'Saisir un relevé de niveau ou une livraison de carburant',
    description: 'Sous le seuil, les rôles d’alerte sont notifiés une fois, jusqu’au retour au-dessus.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: SaisirReleveCarburantDto })
  @ApiResponse({ status: 201, type: ReleveEtGroupeDto })
  @ApiResponse({ status: 422, description: 'Groupe hors service, niveau au-delà de la capacité' })
  saisirReleve(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SaisirReleveCarburantDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<ReleveEtGroupeDto> {
    return this.energie.saisirReleve(id, dto, user);
  }

  @Post(':id/releves/:releveId/annulation')
  @UseGuards(SaisieEnergieGuard)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Annuler un relevé erroné (motif obligatoire, relevé conservé)' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiParam({ name: 'releveId', format: 'uuid' })
  @ApiBody({ type: AnnulerReleveCarburantDto })
  @ApiResponse({ status: 200, type: ReleveEtGroupeDto })
  @ApiResponse({ status: 409, description: 'Relevé déjà annulé' })
  annulerReleve(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('releveId', ParseUUIDPipe) releveId: string,
    @Body() dto: AnnulerReleveCarburantDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<ReleveEtGroupeDto> {
    return this.energie.annulerReleve(id, releveId, dto, user);
  }

  @Get(':id/bilan')
  @UseGuards(LectureEnergieGuard)
  @ApiOperation({ summary: 'Bilan d’une période : niveaux, livraisons, consommation estimée, coupures' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: BilanEnergieDto })
  bilan(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: BilanEnergieQueryDto,
  ): Promise<BilanEnergieDto> {
    return this.energie.bilan(id, query);
  }
}

/** Journal des coupures de courant (chantier MB-02). */
@ApiTags('Maintenance — Énergie')
@ApiBearerAuth('JWT')
@ApiResponse({ status: 403, description: 'Rôle non autorisé' })
@Controller({ path: 'coupures-courant', version: '1' })
export class CoupuresCourantController {
  constructor(private readonly energie: EnergieService) {}

  @Get()
  @UseGuards(LectureEnergieGuard)
  @ApiOperation({ summary: 'Journal des coupures (période, groupe, en cours), plus récentes d’abord' })
  @ApiResponse({ status: 200, type: PaginatedCoupuresDto })
  lister(@Query() query: ListCoupuresQueryDto): Promise<PaginatedCoupuresDto> {
    return this.energie.listerCoupures(query);
  }

  @Post()
  @UseGuards(SaisieEnergieGuard)
  @ApiOperation({ summary: 'Déclarer une coupure (en cours, ou déjà terminée avec sa fin)' })
  @ApiBody({ type: DeclarerCoupureDto })
  @ApiResponse({ status: 201, type: CoupureCourantDto })
  declarer(
    @Body() dto: DeclarerCoupureDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<CoupureCourantDto> {
    return this.energie.declarerCoupure(dto, user);
  }

  @Post(':id/fin')
  @UseGuards(SaisieEnergieGuard)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Clore une coupure en cours (groupe démarré entre-temps possible)' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: TerminerCoupureDto })
  @ApiResponse({ status: 200, type: CoupureCourantDto })
  @ApiResponse({ status: 409, description: 'Coupure déjà terminée, annulée, ou version périmée' })
  terminer(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: TerminerCoupureDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<CoupureCourantDto> {
    return this.energie.terminerCoupure(id, dto, user);
  }

  @Post(':id/annulation')
  @UseGuards(SaisieEnergieGuard)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Annuler une coupure saisie par erreur (motif obligatoire)' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: AnnulerCoupureDto })
  @ApiResponse({ status: 200, type: CoupureCourantDto })
  annuler(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AnnulerCoupureDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<CoupureCourantDto> {
    return this.energie.annulerCoupure(id, dto, user);
  }
}
