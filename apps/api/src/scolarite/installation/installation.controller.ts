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
import {
  AlerteEcartDto,
  AlerteEcartResponseDto,
  AnnulerInstallationDto,
  EcartsQueryDto,
  EcartsResponseDto,
  EtablirInstallationDto,
  InstallationDto,
  ListInstallationsQueryDto,
  PaginatedInstallationsResponseDto,
} from './dto/installation.dto';
import { LectureInstallationGuard, SaisieInstallationGuard } from './installation.guards';
import { InstallationService } from './installation.service';

/**
 * Installation des étudiants en section et écarts d'effectifs (chantier
 * S-04). Rôles configurables (`INSTALLATION_ROLES_*`) : gardes dédiées,
 * `@Roles()` vide ; périmètre vérifié par le service.
 */
@ApiTags('Scolarité — Installation en section')
@ApiBearerAuth('JWT')
@Roles()
@ApiResponse({ status: 403, description: 'Rôle non autorisé ou hors périmètre' })
@Controller({ path: 'installations', version: '1' })
export class InstallationController {
  constructor(private readonly installation: InstallationService) {}

  @Get()
  @UseGuards(LectureInstallationGuard)
  @ApiOperation({
    summary: 'Fiches d’installation : inscriptions actives de l’année et leur installation',
    description: 'Le filtre statut=NON_INSTALLE donne la liste nominative de l’écart.',
  })
  @ApiResponse({ status: 200, type: PaginatedInstallationsResponseDto })
  lister(
    @Query() query: ListInstallationsQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<PaginatedInstallationsResponseDto> {
    return this.installation.lister(query, user);
  }

  @Post()
  @UseGuards(SaisieInstallationGuard)
  @ApiOperation({ summary: 'Établir la fiche d’installation d’un étudiant inscrit (ou le réinstaller)' })
  @ApiBody({ type: EtablirInstallationDto })
  @ApiResponse({ status: 201, type: InstallationDto })
  @ApiResponse({ status: 404, description: 'Inscription introuvable' })
  @ApiResponse({ status: 409, description: 'Déjà installé, ou inscription inactive' })
  @ApiResponse({ status: 422, description: 'Inscription d’une autre année que l’année active' })
  etablir(
    @Body() dto: EtablirInstallationDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<InstallationDto> {
    return this.installation.etablir(dto, user);
  }

  @Get('ecarts')
  @UseGuards(LectureInstallationGuard)
  @ApiOperation({ summary: 'Écart inscrits / installés par classe, avec totaux (paginé par classe)' })
  @ApiResponse({ status: 200, type: EcartsResponseDto })
  ecarts(@Query() query: EcartsQueryDto, @CurrentUser() user: AuthenticatedUser): Promise<EcartsResponseDto> {
    return this.installation.ecarts(query, user);
  }

  @Post('alertes')
  @UseGuards(LectureInstallationGuard)
  @ApiOperation({
    summary: 'Signaler l’écart d’une section aux rôles destinataires (Scolarité par défaut), avec accusé',
  })
  @ApiBody({ type: AlerteEcartDto })
  @ApiResponse({ status: 201, type: AlerteEcartResponseDto })
  @ApiResponse({ status: 422, description: 'Aucun écart, aucun destinataire ou aucune année active' })
  alerter(
    @Body() dto: AlerteEcartDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<AlerteEcartResponseDto> {
    return this.installation.alerter(dto, user);
  }

  @Post(':id/annulation')
  @HttpCode(200)
  @UseGuards(SaisieInstallationGuard)
  @ApiOperation({ summary: 'Annuler une installation saisie par erreur (motif obligatoire)' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: AnnulerInstallationDto })
  @ApiResponse({ status: 200, type: InstallationDto })
  @ApiResponse({ status: 409, description: 'Déjà annulée ou modifiée entre-temps' })
  annuler(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AnnulerInstallationDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<InstallationDto> {
    return this.installation.annuler(id, dto, user);
  }
}
