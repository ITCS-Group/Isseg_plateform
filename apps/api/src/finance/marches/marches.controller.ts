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
  AlertesMarchesResponseDto,
  AttribuerMarcheDto,
  CreerLignePlanDto,
  CreerMarcheDto,
  CreerPlanPassationDto,
  ExecuterMarcheDto,
  LignePlanResponseDto,
  LiquiderMarcheDto,
  ListMarchesQueryDto,
  ListPlansPassationQueryDto,
  MarcheDetailDto,
  MarcheResponseDto,
  ModifierLignePlanDto,
  ModifierPlanPassationDto,
  MotifMarcheDto,
  PaginatedLignesPlanResponseDto,
  PaginatedMarchesResponseDto,
  PaginatedPlansPassationResponseDto,
  PlanPassationDetailDto,
  PlanPassationResponseDto,
  ReceptionMarcheDto,
  RetardsMarchesQueryDto,
  TransitionMarcheDto,
} from './dto/marches.dto';
import { GestionMarchesGuard, LectureMarchesGuard } from './marches.guards';
import { MarchesService } from './marches.service';

const ID = { name: 'id', format: 'uuid' } as const;
const VERSION_409 = { status: 409, description: 'Étape de départ incorrecte ou version périmée' } as const;

/**
 * Plans de passation des marchés (chantier F-06). Rôles configurables
 * (`MARCHES_ROLES_*`) : gardes dédiées, `@Roles()` vide.
 */
@ApiTags('Finance — Marchés publics')
@ApiBearerAuth('JWT')
@Roles()
@ApiResponse({ status: 403, description: 'Rôle non autorisé' })
@JournaliserConsultations('PlanPassation')
@Controller({ path: 'plans-passation', version: '1' })
export class PlansPassationController {
  constructor(private readonly marches: MarchesService) {}

  @Post()
  @UseGuards(GestionMarchesGuard)
  @ApiOperation({ summary: 'Créer le plan de passation d’un exercice' })
  @ApiBody({ type: CreerPlanPassationDto })
  @ApiResponse({ status: 201, type: PlanPassationResponseDto })
  @ApiResponse({ status: 409, description: 'Un plan existe déjà pour cet exercice' })
  creer(
    @Body() dto: CreerPlanPassationDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<PlanPassationResponseDto> {
    return this.marches.creerPlan(dto, user);
  }

  @Get()
  @UseGuards(LectureMarchesGuard)
  @ApiOperation({ summary: 'Plans de passation (filtre exercice, paginé)' })
  @ApiResponse({ status: 200, type: PaginatedPlansPassationResponseDto })
  lister(@Query() query: ListPlansPassationQueryDto): Promise<PaginatedPlansPassationResponseDto> {
    return this.marches.listerPlans(query);
  }

  @Get(':id')
  @UseGuards(LectureMarchesGuard)
  @ApiOperation({ summary: 'Détail d’un plan : nombre de lignes, montant estimé total' })
  @ApiParam(ID)
  @ApiResponse({ status: 200, type: PlanPassationDetailDto })
  @ApiResponse({ status: 404, description: 'Plan introuvable' })
  detail(@Param('id', ParseUUIDPipe) id: string): Promise<PlanPassationDetailDto> {
    return this.marches.detailPlan(id);
  }

  @Patch(':id')
  @UseGuards(GestionMarchesGuard)
  @ApiOperation({ summary: 'Modifier l’intitulé ou les observations du plan' })
  @ApiParam(ID)
  @ApiBody({ type: ModifierPlanPassationDto })
  @ApiResponse({ status: 200, type: PlanPassationResponseDto })
  @ApiResponse({ status: 409, description: 'Version périmée' })
  modifier(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ModifierPlanPassationDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<PlanPassationResponseDto> {
    return this.marches.modifierPlan(id, dto, user);
  }

  @Post(':id/lignes')
  @UseGuards(GestionMarchesGuard)
  @ApiOperation({ summary: 'Ajouter un marché prévu au plan (rang attribué par le système)' })
  @ApiParam(ID)
  @ApiBody({ type: CreerLignePlanDto })
  @ApiResponse({ status: 201, type: LignePlanResponseDto })
  @ApiResponse({ status: 422, description: 'Type ou mode de passation hors référentiel configuré' })
  ajouterLigne(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreerLignePlanDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<LignePlanResponseDto> {
    return this.marches.ajouterLigne(id, dto, user);
  }

  @Get(':id/lignes')
  @UseGuards(LectureMarchesGuard)
  @ApiOperation({ summary: 'Lignes du plan et dernier marché de chacune (paginé)' })
  @ApiParam(ID)
  @ApiResponse({ status: 200, type: PaginatedLignesPlanResponseDto })
  listerLignes(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: ListPlansPassationQueryDto,
  ): Promise<PaginatedLignesPlanResponseDto> {
    return this.marches.listerLignes(id, query);
  }

  @Patch(':id/lignes/:ligneId')
  @UseGuards(GestionMarchesGuard)
  @ApiOperation({ summary: 'Modifier une ligne du plan' })
  @ApiParam(ID)
  @ApiParam({ name: 'ligneId', format: 'uuid' })
  @ApiBody({ type: ModifierLignePlanDto })
  @ApiResponse({ status: 200, type: LignePlanResponseDto })
  @ApiResponse({ status: 409, description: 'Version périmée' })
  modifierLigne(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('ligneId', ParseUUIDPipe) ligneId: string,
    @Body() dto: ModifierLignePlanDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<LignePlanResponseDto> {
    return this.marches.modifierLigne(id, ligneId, dto, user);
  }
}

/**
 * Marchés (chantier F-06) : PLANIFIE → EN_PASSATION → ATTRIBUE →
 * EN_EXECUTION → CONTROLE → LIQUIDE, ou INFRUCTUEUX / ANNULE avec motif.
 * Version exigée sur chaque transition.
 */
@ApiTags('Finance — Marchés publics')
@ApiBearerAuth('JWT')
@Roles()
@ApiResponse({ status: 403, description: 'Rôle non autorisé' })
@JournaliserConsultations('Marche')
@Controller({ path: 'marches', version: '1' })
export class MarchesController {
  constructor(private readonly marches: MarchesService) {}

  @Post()
  @UseGuards(GestionMarchesGuard)
  @ApiOperation({ summary: 'Ouvrir le marché d’une ligne du plan (PLANIFIE)' })
  @ApiBody({ type: CreerMarcheDto })
  @ApiResponse({ status: 201, type: MarcheResponseDto })
  @ApiResponse({ status: 409, description: 'Marché déjà en cours sur la ligne, ou référence déjà utilisée' })
  @ApiResponse({ status: 422, description: 'Ligne inconnue' })
  creer(@Body() dto: CreerMarcheDto, @CurrentUser() user: AuthenticatedUser): Promise<MarcheResponseDto> {
    return this.marches.creerMarche(dto, user);
  }

  @Get()
  @UseGuards(LectureMarchesGuard)
  @ApiOperation({ summary: 'Marchés (filtres statut, exercice, ligne, retard, recherche ; paginé)' })
  @ApiResponse({ status: 200, type: PaginatedMarchesResponseDto })
  lister(@Query() query: ListMarchesQueryDto): Promise<PaginatedMarchesResponseDto> {
    return this.marches.listerMarches(query);
  }

  @Get('retards')
  @UseGuards(LectureMarchesGuard)
  @ApiOperation({ summary: 'Marchés dont l’échéance de l’étape est dépassée (plus anciens d’abord, paginé)' })
  @ApiResponse({ status: 200, type: PaginatedMarchesResponseDto })
  retards(@Query() query: RetardsMarchesQueryDto): Promise<PaginatedMarchesResponseDto> {
    return this.marches.retards(query);
  }

  @Post('alertes')
  @HttpCode(200)
  @UseGuards(GestionMarchesGuard)
  @ApiOperation({
    summary: 'Alerter les gestionnaires des marchés en retard',
    description:
      'Au plus une alerte par marché et par intervalle configuré (MARCHES_ALERTE_INTERVALLE_JOURS).',
  })
  @ApiResponse({ status: 200, type: AlertesMarchesResponseDto })
  alerter(@CurrentUser() user: AuthenticatedUser): Promise<AlertesMarchesResponseDto> {
    return this.marches.alerter(user.id);
  }

  @Get(':id')
  @UseGuards(LectureMarchesGuard)
  @ApiOperation({ summary: 'Détail : historique des étapes, liquidations rattachées' })
  @ApiParam(ID)
  @ApiResponse({ status: 200, type: MarcheDetailDto })
  @ApiResponse({ status: 404, description: 'Marché introuvable' })
  detail(@Param('id', ParseUUIDPipe) id: string): Promise<MarcheDetailDto> {
    return this.marches.detail(id);
  }

  @Post(':id/passation')
  @HttpCode(200)
  @UseGuards(GestionMarchesGuard)
  @ApiOperation({ summary: 'Lancer la passation (depuis PLANIFIE)' })
  @ApiParam(ID)
  @ApiBody({ type: TransitionMarcheDto })
  @ApiResponse({ status: 200, type: MarcheResponseDto })
  @ApiResponse(VERSION_409)
  lancerPassation(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: TransitionMarcheDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<MarcheResponseDto> {
    return this.marches.lancerPassation(id, dto, user);
  }

  @Post(':id/attribution')
  @HttpCode(200)
  @UseGuards(GestionMarchesGuard)
  @ApiOperation({ summary: 'Attribuer le marché : titulaire, montant (depuis EN_PASSATION)' })
  @ApiParam(ID)
  @ApiBody({ type: AttribuerMarcheDto })
  @ApiResponse({ status: 200, type: MarcheResponseDto })
  @ApiResponse(VERSION_409)
  attribuer(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AttribuerMarcheDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<MarcheResponseDto> {
    return this.marches.attribuer(id, dto, user);
  }

  @Post(':id/execution')
  @HttpCode(200)
  @UseGuards(GestionMarchesGuard)
  @ApiOperation({ summary: 'Démarrer l’exécution, engagement F-02 facultatif (depuis ATTRIBUE)' })
  @ApiParam(ID)
  @ApiBody({ type: ExecuterMarcheDto })
  @ApiResponse({ status: 200, type: MarcheResponseDto })
  @ApiResponse(VERSION_409)
  @ApiResponse({ status: 422, description: 'Engagement inconnu' })
  demarrerExecution(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ExecuterMarcheDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<MarcheResponseDto> {
    return this.marches.demarrerExecution(id, dto, user);
  }

  @Post(':id/reception')
  @HttpCode(200)
  @UseGuards(GestionMarchesGuard)
  @ApiOperation({ summary: 'Réception : passage au contrôle (depuis EN_EXECUTION)' })
  @ApiParam(ID)
  @ApiBody({ type: ReceptionMarcheDto })
  @ApiResponse({ status: 200, type: MarcheResponseDto })
  @ApiResponse(VERSION_409)
  receptionner(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReceptionMarcheDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<MarcheResponseDto> {
    return this.marches.receptionner(id, dto, user);
  }

  @Post(':id/liquidation')
  @HttpCode(200)
  @UseGuards(GestionMarchesGuard)
  @ApiOperation({ summary: 'Clore par la liquidation, liquidations F-04 rattachées (depuis CONTROLE)' })
  @ApiParam(ID)
  @ApiBody({ type: LiquiderMarcheDto })
  @ApiResponse({ status: 200, type: MarcheResponseDto })
  @ApiResponse({
    status: 409,
    description: 'Étape ou version, mandat annulé, liquidation déjà rattachée à un marché',
  })
  @ApiResponse({ status: 422, description: 'Liquidation inconnue ou d’un autre engagement' })
  liquider(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: LiquiderMarcheDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<MarcheResponseDto> {
    return this.marches.liquider(id, dto, user);
  }

  @Post(':id/infructueux')
  @HttpCode(200)
  @UseGuards(GestionMarchesGuard)
  @ApiOperation({ summary: 'Déclarer la passation infructueuse (motif obligatoire)' })
  @ApiParam(ID)
  @ApiBody({ type: MotifMarcheDto })
  @ApiResponse({ status: 200, type: MarcheResponseDto })
  @ApiResponse(VERSION_409)
  declarerInfructueux(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: MotifMarcheDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<MarcheResponseDto> {
    return this.marches.declarerInfructueux(id, dto, user);
  }

  @Post(':id/annulation')
  @HttpCode(200)
  @UseGuards(GestionMarchesGuard)
  @ApiOperation({ summary: 'Annuler un marché en cours (motif obligatoire)' })
  @ApiParam(ID)
  @ApiBody({ type: MotifMarcheDto })
  @ApiResponse({ status: 200, type: MarcheResponseDto })
  @ApiResponse(VERSION_409)
  annuler(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: MotifMarcheDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<MarcheResponseDto> {
    return this.marches.annuler(id, dto, user);
  }
}
