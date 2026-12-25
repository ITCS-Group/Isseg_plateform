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
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../auth/interfaces/auth.interfaces';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { PaginationDto } from '../common/dto/pagination.dto';
import {
  AbandonnerMemoireDto,
  AvisEncadrantDto,
  ChangerEncadrementDto,
  DeciderSujetDto,
  DeposerManuscritDto,
  ListMemoiresQueryDto,
  MemoireDetailDto,
  ModifierMemoireDto,
  PaginatedMemoiresDto,
  PaginatedSujetsDto,
  ProgrammerSoutenanceDto,
  ProposerMemoireDto,
  RepertoireSujetsQueryDto,
  SaisirResultatDto,
  SujetProcheDto,
  SujetsProchesQueryDto,
} from './dto/memoires.dto';
import { LectureMemoiresGuard } from './memoires.guards';
import { MemoiresService } from './memoires.service';

/**
 * Mémoires de fin d'études (chantier R-01). Les droits dépendent du mémoire
 * (étudiant, encadrant, jury, périmètre) et de rôles configurables
 * (`MEMOIRES_ROLES_*`) : ils sont vérifiés par le service.
 */
@ApiTags('Mémoires de fin d’études')
@ApiBearerAuth('JWT')
@Controller({ path: 'memoires', version: '1' })
export class MemoiresController {
  constructor(private readonly memoires: MemoiresService) {}

  @Get('sujets')
  @ApiOperation({ summary: 'Répertoire des sujets déjà pris (tout compte connecté, sans nom)' })
  @ApiResponse({ status: 200, type: PaginatedSujetsDto })
  repertoire(@Query() query: RepertoireSujetsQueryDto): Promise<PaginatedSujetsDto> {
    return this.memoires.repertoire(query);
  }

  @Get('sujets-proches')
  @ApiOperation({ summary: 'Sujets ressemblants, dont ceux de la Bibliothèque (10 au plus)' })
  @ApiResponse({ status: 200, type: [SujetProcheDto] })
  sujetsProches(
    @Query() query: SujetsProchesQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<SujetProcheDto[]> {
    return this.memoires.sujetsProches(query.sujet, user);
  }

  @Get('moi')
  @ApiOperation({ summary: 'Mes mémoires (étudiant)' })
  @ApiResponse({ status: 200, type: PaginatedMemoiresDto })
  miens(@Query() query: PaginationDto, @CurrentUser() user: AuthenticatedUser): Promise<PaginatedMemoiresDto> {
    return this.memoires.miens(query, user);
  }

  @Get('encadres')
  @ApiOperation({ summary: 'Mémoires que j’encadre ou dont je compose le jury' })
  @ApiResponse({ status: 200, type: PaginatedMemoiresDto })
  encadres(
    @Query() query: PaginationDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<PaginatedMemoiresDto> {
    return this.memoires.encadres(query, user);
  }

  @Get()
  @UseGuards(LectureMemoiresGuard)
  @ApiOperation({ summary: 'Tous les mémoires, ou ceux du périmètre du compte' })
  @ApiResponse({ status: 200, type: PaginatedMemoiresDto })
  lister(
    @Query() query: ListMemoiresQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<PaginatedMemoiresDto> {
    return this.memoires.lister(query, user);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Détail d’un mémoire : jury, pièces et historique' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: MemoireDetailDto })
  @ApiResponse({ status: 404, description: 'Mémoire introuvable ou hors de portée du compte' })
  detail(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<MemoireDetailDto> {
    return this.memoires.detail(id, user);
  }

  @Post()
  @ApiOperation({ summary: 'Proposer un sujet (étudiant inscrit), ou le saisir pour un étudiant (gestion)' })
  @ApiResponse({ status: 201, type: MemoireDetailDto })
  @ApiResponse({ status: 409, description: 'Sujet déjà pris, ou mémoire déjà en cours' })
  @ApiResponse({ status: 422, description: 'Aucune inscription active' })
  proposer(@Body() dto: ProposerMemoireDto, @CurrentUser() user: AuthenticatedUser): Promise<MemoireDetailDto> {
    return this.memoires.proposer(dto, user);
  }

  @Put(':id')
  @ApiOperation({ summary: 'Corriger le sujet (étudiant : avant validation ; gestion : motif requis après)' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: MemoireDetailDto })
  @ApiResponse({ status: 409, description: 'État ou version du mémoire incompatible' })
  modifier(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ModifierMemoireDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<MemoireDetailDto> {
    return this.memoires.modifier(id, dto, user);
  }

  @Post(':id/decision-sujet')
  @HttpCode(200)
  @ApiOperation({ summary: 'Valider le sujet et désigner l’encadrant, ou refuser avec motif' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: MemoireDetailDto })
  @ApiResponse({ status: 409, description: 'État ou version du mémoire incompatible' })
  deciderSujet(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DeciderSujetDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<MemoireDetailDto> {
    return this.memoires.deciderSujet(id, dto, user);
  }

  @Post(':id/encadrement')
  @HttpCode(200)
  @ApiOperation({ summary: 'Changer d’encadrant avant l’autorisation de soutenance' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: MemoireDetailDto })
  @ApiResponse({ status: 409, description: 'État ou version du mémoire incompatible' })
  changerEncadrement(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ChangerEncadrementDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<MemoireDetailDto> {
    return this.memoires.changerEncadrement(id, dto, user);
  }

  @Post(':id/manuscrit')
  @HttpCode(200)
  @ApiOperation({ summary: 'Déposer le manuscrit (étudiant ou gestion)' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: MemoireDetailDto })
  @ApiResponse({ status: 409, description: 'État ou version du mémoire incompatible' })
  deposer(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DeposerManuscritDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<MemoireDetailDto> {
    return this.memoires.deposer(id, dto, user);
  }

  @Post(':id/avis-encadrant')
  @HttpCode(200)
  @ApiOperation({ summary: 'Autoriser la soutenance ou demander des corrections (encadrant seul)' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: MemoireDetailDto })
  @ApiResponse({ status: 409, description: 'État ou version du mémoire incompatible' })
  donnerAvis(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AvisEncadrantDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<MemoireDetailDto> {
    return this.memoires.donnerAvis(id, dto, user);
  }

  @Post(':id/soutenance')
  @HttpCode(200)
  @ApiOperation({ summary: 'Fixer ou refixer la date, le lieu et le jury' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: MemoireDetailDto })
  @ApiResponse({ status: 409, description: 'État ou version du mémoire incompatible' })
  programmer(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ProgrammerSoutenanceDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<MemoireDetailDto> {
    return this.memoires.programmer(id, dto, user);
  }

  @Post(':id/resultat')
  @HttpCode(200)
  @ApiOperation({ summary: 'Saisir le résultat du jury, sur procès-verbal' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: MemoireDetailDto })
  @ApiResponse({ status: 409, description: 'État ou version du mémoire incompatible' })
  saisirResultat(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SaisirResultatDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<MemoireDetailDto> {
    return this.memoires.saisirResultat(id, dto, user);
  }

  @Post(':id/abandon')
  @HttpCode(200)
  @ApiOperation({ summary: 'Retirer sa proposition, ou constater l’abandon (motif obligatoire)' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: MemoireDetailDto })
  @ApiResponse({ status: 409, description: 'État ou version du mémoire incompatible' })
  abandonner(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AbandonnerMemoireDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<MemoireDetailDto> {
    return this.memoires.abandonner(id, dto, user);
  }
}
