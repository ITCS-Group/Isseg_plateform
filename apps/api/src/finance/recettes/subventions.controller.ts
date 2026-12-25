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
  AjouterReceptionDto,
  AlertesSubventionsResponseDto,
  AnnulerReceptionDto,
  CreerSubventionDto,
  ListRetardsQueryDto,
  ListSubventionsQueryDto,
  ModifierSubventionDto,
  PaginatedSubventionsResponseDto,
  SubventionDetailDto,
  SubventionResponseDto,
  SuiviExerciceDto,
  SuiviQueryDto,
} from './dto/subventions.dto';
import { GestionSubventionsGuard, LectureRecettesGuard } from './recettes.guards';
import { SubventionsService } from './subventions.service';

/**
 * Suivi des subventions trimestrielles de l'État (chantier F-05) : montant
 * attendu par exercice et trimestre, réceptions constatées, écart, retards
 * et alertes. Rôles configurables (`SUBVENTIONS_ROLES_*`, `RECETTES_ROLES_LECTURE`).
 */
@ApiTags('Finance — Subventions trimestrielles')
@ApiBearerAuth('JWT')
@Roles()
@ApiResponse({ status: 403, description: 'Rôle non autorisé' })
@JournaliserConsultations('SubventionTrimestrielle')
@Controller({ path: 'subventions-trimestrielles', version: '1' })
export class SubventionsController {
  constructor(private readonly subventions: SubventionsService) {}

  @Post()
  @UseGuards(GestionSubventionsGuard)
  @ApiOperation({ summary: 'Saisir le montant attendu d’un trimestre' })
  @ApiBody({ type: CreerSubventionDto })
  @ApiResponse({ status: 201, type: SubventionResponseDto })
  @ApiResponse({ status: 409, description: 'Trimestre déjà saisi pour cet exercice' })
  creer(
    @Body() dto: CreerSubventionDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<SubventionResponseDto> {
    return this.subventions.creer(dto, user);
  }

  @Get()
  @UseGuards(LectureRecettesGuard)
  @ApiOperation({ summary: 'Échéancier des subventions (filtre exercice, paginé)' })
  @ApiResponse({ status: 200, type: PaginatedSubventionsResponseDto })
  lister(@Query() query: ListSubventionsQueryDto): Promise<PaginatedSubventionsResponseDto> {
    return this.subventions.lister(query);
  }

  @Get('suivi')
  @UseGuards(LectureRecettesGuard)
  @ApiOperation({ summary: 'Attendu / reçu / écart par trimestre d’un exercice, et totaux' })
  @ApiResponse({ status: 200, type: SuiviExerciceDto })
  suivi(@Query() query: SuiviQueryDto): Promise<SuiviExerciceDto> {
    return this.subventions.suivi(query.exercice);
  }

  @Get('retards')
  @UseGuards(LectureRecettesGuard)
  @ApiOperation({ summary: 'Trimestres échus non entièrement reçus (paginé)' })
  @ApiResponse({ status: 200, type: PaginatedSubventionsResponseDto })
  retards(@Query() query: ListRetardsQueryDto): Promise<PaginatedSubventionsResponseDto> {
    return this.subventions.retards(query);
  }

  @Post('alertes')
  @HttpCode(200)
  @UseGuards(GestionSubventionsGuard)
  @ApiOperation({
    summary: 'Alerter sur les trimestres échus non reçus',
    description:
      'Au plus une alerte par trimestre et par intervalle configuré (SUBVENTIONS_ALERTE_INTERVALLE_JOURS).',
  })
  @ApiResponse({ status: 200, type: AlertesSubventionsResponseDto })
  alerter(@CurrentUser() user: AuthenticatedUser): Promise<AlertesSubventionsResponseDto> {
    return this.subventions.alerter(user.id);
  }

  @Get(':id')
  @UseGuards(LectureRecettesGuard)
  @ApiOperation({ summary: 'Détail d’un trimestre et ses réceptions' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: SubventionDetailDto })
  @ApiResponse({ status: 404, description: 'Subvention introuvable' })
  detail(@Param('id', ParseUUIDPipe) id: string): Promise<SubventionDetailDto> {
    return this.subventions.detail(id);
  }

  @Patch(':id')
  @UseGuards(GestionSubventionsGuard)
  @ApiOperation({ summary: 'Modifier le montant attendu, l’échéance ou les observations' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: ModifierSubventionDto })
  @ApiResponse({ status: 200, type: SubventionResponseDto })
  @ApiResponse({ status: 409, description: 'Version périmée' })
  modifier(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ModifierSubventionDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<SubventionResponseDto> {
    return this.subventions.modifier(id, dto, user);
  }

  @Post(':id/receptions')
  @UseGuards(GestionSubventionsGuard)
  @ApiOperation({ summary: 'Constater une réception (versement total ou partiel)' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: AjouterReceptionDto })
  @ApiResponse({ status: 201, type: SubventionDetailDto })
  @ApiResponse({ status: 409, description: 'Version périmée' })
  @ApiResponse({ status: 422, description: 'Ordre de recettes non rattachable' })
  ajouterReception(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AjouterReceptionDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<SubventionDetailDto> {
    return this.subventions.ajouterReception(id, dto, user);
  }

  @Post(':id/receptions/:receptionId/annulation')
  @HttpCode(200)
  @UseGuards(GestionSubventionsGuard)
  @ApiOperation({ summary: 'Annuler une réception erronée (motif obligatoire, aucune suppression)' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiParam({ name: 'receptionId', format: 'uuid' })
  @ApiBody({ type: AnnulerReceptionDto })
  @ApiResponse({ status: 200, type: SubventionDetailDto })
  @ApiResponse({ status: 409, description: 'Réception déjà annulée, ou version périmée' })
  annulerReception(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('receptionId', ParseUUIDPipe) receptionId: string,
    @Body() dto: AnnulerReceptionDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<SubventionDetailDto> {
    return this.subventions.annulerReception(id, receptionId, dto, user);
  }
}
