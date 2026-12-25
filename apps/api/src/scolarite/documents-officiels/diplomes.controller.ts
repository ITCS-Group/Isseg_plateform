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
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { DiplomesService, ROLE_SIGNATURE_DEPARTEMENT } from './diplomes.service';
import {
  AnnulationDiplomeGuard,
  ElaborationDiplomeGuard,
  ListeDiplomesGuard,
  SignatureDirectionDiplomeGuard,
} from './documents-officiels.guards';
import {
  AnnulationDto,
  DelivranceDto,
  DiplomeDetailDto,
  ElaborerDiplomeDto,
  ListDiplomesQueryDto,
  MesDiplomesQueryDto,
  PaginatedDiplomesResponseDto,
  RejetDto,
  VersionDto,
} from './dto/diplomes.dto';

/**
 * Diplômes (chantier S-05) : élaborés par la Scolarité, signés par le chef de
 * département puis par la direction, délivrés (et au besoin annulés) par la
 * Scolarité. Rôles
 * configurables (`DIPLOME_ROLES_*`) sauf la signature du département
 * (`CHEF_DEPARTEMENT`, restreinte au département de la filière).
 */
@ApiTags('Scolarité — Diplômes (S-05)')
@ApiBearerAuth('JWT')
@Roles()
@ApiResponse({ status: 403, description: 'Rôle non autorisé' })
@Controller({ path: 'diplomes', version: '1' })
export class DiplomesController {
  constructor(private readonly diplomes: DiplomesService) {}

  @Post()
  @UseGuards(ElaborationDiplomeGuard)
  @ApiOperation({ summary: 'Élaborer un diplôme (par matricule) ; le chef du département est notifié' })
  @ApiBody({ type: ElaborerDiplomeDto })
  @ApiResponse({ status: 201, type: DiplomeDetailDto })
  @ApiResponse({ status: 404, description: 'Matricule inconnu' })
  @ApiResponse({
    status: 409,
    description: 'Un diplôme est déjà en vigueur pour cet étudiant et cette année',
  })
  @ApiResponse({ status: 422, description: 'Aucune inscription pour l’année, ou filière sans département' })
  elaborer(
    @Body() dto: ElaborerDiplomeDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<DiplomeDetailDto> {
    return this.diplomes.elaborer(dto, user);
  }

  @Get()
  @UseGuards(ListeDiplomesGuard)
  @ApiOperation({
    summary: 'Diplômes (filtres statut, département, étudiant ; paginé)',
    description: 'Le chef de département ne voit que les diplômes de son département.',
  })
  @ApiResponse({ status: 200, type: PaginatedDiplomesResponseDto })
  lister(
    @Query() query: ListDiplomesQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<PaginatedDiplomesResponseDto> {
    return this.diplomes.lister(query, user);
  }

  @Get('mes-diplomes')
  @Roles('ETUDIANT')
  @ApiOperation({ summary: 'Diplômes de l’étudiant connecté (paginé)' })
  @ApiResponse({ status: 200, type: PaginatedDiplomesResponseDto })
  miens(
    @Query() query: MesDiplomesQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<PaginatedDiplomesResponseDto> {
    return this.diplomes.miens(query, user);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Détail d’un diplôme, ses signatures et son journal',
    description: 'Rôles de lecture, chef du département, ou étudiant titulaire ; 404 sinon.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: DiplomeDetailDto })
  detail(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<DiplomeDetailDto> {
    return this.diplomes.detail(id, user);
  }

  @Post(':id/signature-departement')
  @HttpCode(200)
  @Roles(ROLE_SIGNATURE_DEPARTEMENT)
  @ApiOperation({ summary: 'Première signature : chef du département de la filière' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: VersionDto })
  @ApiResponse({ status: 200, type: DiplomeDetailDto })
  @ApiResponse({ status: 409, description: 'Diplôme déjà signé ou rejeté, ou modifié entre-temps' })
  signerDepartement(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: VersionDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<DiplomeDetailDto> {
    return this.diplomes.signerDepartement(id, dto, user);
  }

  @Post(':id/signature-direction')
  @HttpCode(200)
  @UseGuards(SignatureDirectionDiplomeGuard)
  @ApiOperation({
    summary: 'Seconde signature : direction ; le document numéroté est demandé (B-06)',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: VersionDto })
  @ApiResponse({ status: 200, type: DiplomeDetailDto })
  @ApiResponse({
    status: 409,
    description: 'Signature du département absente, registre DIPLOMES absent, ou diplôme modifié entre-temps',
  })
  signerDirection(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: VersionDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<DiplomeDetailDto> {
    return this.diplomes.signerDirection(id, dto, user);
  }

  @Post(':id/rejet')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Rejeter le diplôme (motif obligatoire), avant la signature de la direction',
    description: 'La Scolarité, ou le signataire attendu (refus de signer).',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: RejetDto })
  @ApiResponse({ status: 200, type: DiplomeDetailDto })
  @ApiResponse({ status: 409, description: 'Diplôme déjà signé par la direction, rejeté, ou modifié' })
  rejeter(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RejetDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<DiplomeDetailDto> {
    return this.diplomes.rejeter(id, dto, user);
  }

  @Post(':id/delivrance')
  @HttpCode(200)
  @UseGuards(ElaborationDiplomeGuard)
  @ApiOperation({ summary: 'Délivrer le diplôme signé (PDF archivé) : à qui, par qui, quand' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: DelivranceDto })
  @ApiResponse({ status: 200, type: DiplomeDetailDto })
  @ApiResponse({ status: 409, description: 'Diplôme non signé, PDF non archivé, ou diplôme modifié' })
  delivrer(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DelivranceDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<DiplomeDetailDto> {
    return this.diplomes.delivrer(id, dto, user);
  }

  @Post(':id/annulation')
  @HttpCode(200)
  @UseGuards(AnnulationDiplomeGuard)
  @ApiOperation({
    summary: 'Annuler un diplôme signé par la direction (motif obligatoire), délivré ou non',
    description:
      'Le document est révoqué : la vérification publique le déclare non valide. Un nouveau diplôme peut ' +
      'être élaboré pour la même année. L’étudiant et les signataires sont notifiés.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: AnnulationDto })
  @ApiResponse({ status: 200, type: DiplomeDetailDto })
  @ApiResponse({
    status: 409,
    description: 'Diplôme non signé par la direction (rejet), déjà annulé, ou modifié',
  })
  annuler(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AnnulationDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<DiplomeDetailDto> {
    return this.diplomes.annuler(id, dto, user);
  }
}
