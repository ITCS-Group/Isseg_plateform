import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../auth/interfaces/auth.interfaces';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { AccesService, GestionLaboratoiresGuard } from './acces.service';
import {
  AccesLaboratoiresDto,
  AnnulerDto,
  BilanLaboratoireDto,
  BilanLaboratoireQueryDto,
  ConsommableDto,
  CreerConsommableDto,
  CreerEquipementDto,
  CreerLaboratoireDto,
  EnregistrerSeanceDto,
  EquipementDto,
  LaboratoireDetailDto,
  ListClassesLaboratoiresQueryDto,
  ListConsommablesQueryDto,
  ListEquipementsQueryDto,
  ListLaboratoiresQueryDto,
  ListMouvementsQueryDto,
  ListSeancesQueryDto,
  ModifierConsommableDto,
  ModifierEquipementDto,
  ModifierLaboratoireDto,
  MouvementEtStockDto,
  PaginatedClassesLaboratoiresDto,
  PaginatedConsommablesDto,
  PaginatedEquipementsDto,
  PaginatedLaboratoiresDto,
  PaginatedMouvementsDto,
  PaginatedSeancesTpDto,
  SaisirMouvementDto,
  SeanceTpDto,
} from './dto/laboratoires.dto';
import { LaboratoiresService } from './laboratoires.service';
import { SeancesTpService } from './seances-tp.service';
import { StocksService } from './stocks.service';

/**
 * Aucune garde de rôle sur la plupart des routes : le responsable d'un
 * laboratoire le tient quel que soit son rôle. Les services vérifient les
 * droits sur le laboratoire visé (`AccesService`).
 */
@ApiTags('Laboratoires')
@ApiBearerAuth('JWT')
@ApiResponse({ status: 403, description: 'Ni responsable de ce laboratoire, ni rôle autorisé' })
@Controller({ path: 'laboratoires', version: '1' })
export class LaboratoiresController {
  constructor(
    private readonly laboratoires: LaboratoiresService,
    private readonly stocks: StocksService,
    private readonly seances: SeancesTpService,
    private readonly acces: AccesService,
  ) {}

  // ── Chemins fixes, avant « :id » ──────────────────────────────────────────

  @Get('acces')
  @ApiOperation({ summary: 'Ce que l’appelant peut faire (menu du portail)' })
  @ApiResponse({ status: 200, type: AccesLaboratoiresDto })
  mesAcces(@CurrentUser() user: AuthenticatedUser): Promise<AccesLaboratoiresDto> {
    return this.acces.resume(user);
  }

  @Get('classes')
  @ApiOperation({ summary: 'Classes à proposer pour une séance' })
  @ApiResponse({ status: 200, type: PaginatedClassesLaboratoiresDto })
  classes(
    @Query() query: ListClassesLaboratoiresQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<PaginatedClassesLaboratoiresDto> {
    return this.laboratoires.listerClasses(query, user);
  }

  // ── Laboratoires ──────────────────────────────────────────────────────────

  @Get()
  @ApiOperation({ summary: 'Laboratoires visibles : tous selon le rôle, sinon ceux de l’appelant' })
  @ApiResponse({ status: 200, type: PaginatedLaboratoiresDto })
  lister(
    @Query() query: ListLaboratoiresQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<PaginatedLaboratoiresDto> {
    return this.laboratoires.lister(query, user);
  }

  @Post()
  @UseGuards(GestionLaboratoiresGuard)
  @ApiOperation({ summary: 'Créer un laboratoire et désigner son responsable' })
  @ApiResponse({ status: 201, type: LaboratoireDetailDto })
  @ApiResponse({ status: 409, description: 'Code déjà utilisé' })
  creer(@Body() dto: CreerLaboratoireDto, @CurrentUser() user: AuthenticatedUser): Promise<LaboratoireDetailDto> {
    return this.laboratoires.creer(dto, user);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Un laboratoire, avec ce qui demande attention' })
  @ApiResponse({ status: 200, type: LaboratoireDetailDto })
  detail(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<LaboratoireDetailDto> {
    return this.laboratoires.detail(id, user);
  }

  @Put(':id')
  @UseGuards(GestionLaboratoiresGuard)
  @ApiOperation({ summary: 'Modifier la fiche, changer le responsable, désactiver ou réactiver' })
  @ApiResponse({ status: 200, type: LaboratoireDetailDto })
  @ApiResponse({ status: 409, description: 'Version périmée' })
  modifier(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ModifierLaboratoireDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<LaboratoireDetailDto> {
    return this.laboratoires.modifier(id, dto, user);
  }

  @Get(':id/bilan')
  @ApiOperation({ summary: 'Bilan d’une période, pour le rapport annuel' })
  @ApiResponse({ status: 200, type: BilanLaboratoireDto })
  bilan(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: BilanLaboratoireQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<BilanLaboratoireDto> {
    return this.laboratoires.bilan(id, query, user);
  }

  // ── Équipements ───────────────────────────────────────────────────────────

  @Get(':id/equipements')
  @ApiOperation({ summary: 'Matériel à l’inventaire, en panne ou sorti' })
  @ApiResponse({ status: 200, type: PaginatedEquipementsDto })
  equipements(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: ListEquipementsQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<PaginatedEquipementsDto> {
    return this.laboratoires.listerEquipements(id, query, user);
  }

  @Post(':id/equipements')
  @ApiOperation({ summary: 'Ajouter un matériel à l’inventaire' })
  @ApiResponse({ status: 201, type: EquipementDto })
  @ApiResponse({ status: 409, description: 'Désignation déjà présente' })
  creerEquipement(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreerEquipementDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<EquipementDto> {
    return this.laboratoires.creerEquipement(id, dto, user);
  }

  @Put('equipements/:equipementId')
  @ApiOperation({ summary: 'Corriger un matériel : quantité, pannes, observations' })
  @ApiResponse({ status: 200, type: EquipementDto })
  @ApiResponse({ status: 409, description: 'Version périmée ou désignation déjà présente' })
  modifierEquipement(
    @Param('equipementId', ParseUUIDPipe) id: string,
    @Body() dto: ModifierEquipementDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<EquipementDto> {
    return this.laboratoires.modifierEquipement(id, dto, user);
  }

  // ── Consommables et stock ─────────────────────────────────────────────────

  @Get(':id/consommables')
  @ApiOperation({ summary: 'Consommables et stock restant' })
  @ApiResponse({ status: 200, type: PaginatedConsommablesDto })
  consommables(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: ListConsommablesQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<PaginatedConsommablesDto> {
    return this.stocks.lister(id, query, user);
  }

  @Post(':id/consommables')
  @ApiOperation({ summary: 'Ajouter un consommable (stock nul jusqu’à la première entrée)' })
  @ApiResponse({ status: 201, type: ConsommableDto })
  @ApiResponse({ status: 409, description: 'Désignation déjà présente' })
  creerConsommable(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreerConsommableDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<ConsommableDto> {
    return this.stocks.creer(id, dto, user);
  }

  @Get('consommables/:consommableId')
  @ApiOperation({ summary: 'Un consommable et son stock' })
  @ApiResponse({ status: 200, type: ConsommableDto })
  consommable(
    @Param('consommableId', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<ConsommableDto> {
    return this.stocks.detail(id, user);
  }

  @Put('consommables/:consommableId')
  @ApiOperation({ summary: 'Corriger la fiche d’un consommable (jamais son stock)' })
  @ApiResponse({ status: 200, type: ConsommableDto })
  @ApiResponse({ status: 422, description: 'Unité modifiée après un mouvement' })
  modifierConsommable(
    @Param('consommableId', ParseUUIDPipe) id: string,
    @Body() dto: ModifierConsommableDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<ConsommableDto> {
    return this.stocks.modifier(id, dto, user);
  }

  @Get('consommables/:consommableId/mouvements')
  @ApiOperation({ summary: 'Entrées et sorties, les plus récentes d’abord' })
  @ApiResponse({ status: 200, type: PaginatedMouvementsDto })
  mouvements(
    @Param('consommableId', ParseUUIDPipe) id: string,
    @Query() query: ListMouvementsQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<PaginatedMouvementsDto> {
    return this.stocks.listerMouvements(id, query, user);
  }

  @Post('consommables/:consommableId/mouvements')
  @ApiOperation({ summary: 'Saisir une entrée, ou une sortie hors séance avec son motif' })
  @ApiResponse({ status: 201, type: MouvementEtStockDto })
  @ApiResponse({ status: 422, description: 'Stock insuffisant ou laboratoire désactivé' })
  saisirMouvement(
    @Param('consommableId', ParseUUIDPipe) id: string,
    @Body() dto: SaisirMouvementDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<MouvementEtStockDto> {
    return this.stocks.saisir(id, dto, user);
  }

  @Post('mouvements/:mouvementId/annulation')
  @HttpCode(200)
  @ApiOperation({ summary: 'Annuler un mouvement erroné (motif obligatoire, mouvement conservé)' })
  @ApiResponse({ status: 200, type: MouvementEtStockDto })
  @ApiResponse({ status: 409, description: 'Déjà annulé' })
  @ApiResponse({ status: 422, description: 'Entrée déjà consommée, ou sortie d’une séance' })
  annulerMouvement(
    @Param('mouvementId', ParseUUIDPipe) id: string,
    @Body() dto: AnnulerDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<MouvementEtStockDto> {
    return this.stocks.annuler(id, dto, user);
  }

  // ── Séances de travaux pratiques ──────────────────────────────────────────

  @Get(':id/seances')
  @ApiOperation({ summary: 'Séances tenues, avec leurs consommations' })
  @ApiResponse({ status: 200, type: PaginatedSeancesTpDto })
  listerSeances(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: ListSeancesQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<PaginatedSeancesTpDto> {
    return this.seances.lister(id, query, user);
  }

  @Post(':id/seances')
  @ApiOperation({ summary: 'Enregistrer une séance tenue ; ses consommations sortent du stock' })
  @ApiResponse({ status: 201, type: SeanceTpDto })
  @ApiResponse({ status: 422, description: 'Stock insuffisant ou laboratoire désactivé' })
  enregistrerSeance(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: EnregistrerSeanceDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<SeanceTpDto> {
    return this.seances.enregistrer(id, dto, user);
  }

  @Post('seances/:seanceId/annulation')
  @HttpCode(200)
  @ApiOperation({ summary: 'Annuler une séance erronée ; le stock consommé est rendu' })
  @ApiResponse({ status: 200, type: SeanceTpDto })
  @ApiResponse({ status: 409, description: 'Déjà annulée' })
  annulerSeance(
    @Param('seanceId', ParseUUIDPipe) id: string,
    @Body() dto: AnnulerDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<SeanceTpDto> {
    return this.seances.annuler(id, dto, user);
  }
}
