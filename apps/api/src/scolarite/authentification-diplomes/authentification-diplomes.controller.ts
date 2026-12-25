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
  InstructionAuthentificationGuard,
  LectureAuthentificationGuard,
} from './authentification-diplomes.guards';
import { AuthentificationDiplomesService } from './authentification-diplomes.service';
import {
  AuthentificationDetailDto,
  ClasserAuthentificationDto,
  ComparaisonAuthentificationDto,
  ComparaisonQueryDto,
  ConclureAuthentificationDto,
  CreerAuthentificationDto,
  JoindreScanDto,
  ListAuthentificationsQueryDto,
  PaginatedAuthentificationsResponseDto,
} from './dto/authentification-diplomes.dto';

/**
 * Authentification des diplômes (chantier S-08) : un tiers demande à l'ISSEG
 * si un diplôme est authentique. À distinguer de la vérification publique par
 * QR code (`GET /documents/verification/:jeton`, B-06), sans instruction.
 * Rôles configurables (`AUTHENTIFICATION_DIPLOMES_ROLES_*`) : gardes dédiées,
 * `@Roles()` vide.
 */
@ApiTags('Scolarité — Authentification des diplômes (S-08)')
@ApiBearerAuth('JWT')
@Roles()
@ApiResponse({ status: 403, description: 'Rôle non autorisé' })
@Controller({ path: 'authentifications-diplomes', version: '1' })
export class AuthentificationDiplomesController {
  constructor(private readonly authentifications: AuthentificationDiplomesService) {}

  @Post()
  @UseGuards(InstructionAuthentificationGuard)
  @ApiOperation({ summary: 'Enregistrer une demande, avec ce qui est lu sur le diplôme présenté' })
  @ApiBody({ type: CreerAuthentificationDto })
  @ApiResponse({ status: 201, type: AuthentificationDetailDto })
  creer(
    @Body() dto: CreerAuthentificationDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<AuthentificationDetailDto> {
    return this.authentifications.creer(dto, user);
  }

  @Get()
  @UseGuards(LectureAuthentificationGuard)
  @ApiOperation({ summary: 'Demandes d’authentification (filtres statut, résultat, recherche ; paginé)' })
  @ApiResponse({ status: 200, type: PaginatedAuthentificationsResponseDto })
  lister(@Query() query: ListAuthentificationsQueryDto): Promise<PaginatedAuthentificationsResponseDto> {
    return this.authentifications.lister(query);
  }

  @Get(':id')
  @UseGuards(LectureAuthentificationGuard)
  @ApiOperation({ summary: 'Détail d’une demande, sa comparaison figée et son journal' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: AuthentificationDetailDto })
  @ApiResponse({ status: 404, description: 'Demande introuvable' })
  detail(@Param('id', ParseUUIDPipe) id: string): Promise<AuthentificationDetailDto> {
    return this.authentifications.detail(id);
  }

  @Post(':id/scan')
  @HttpCode(200)
  @UseGuards(InstructionAuthentificationGuard)
  @ApiOperation({ summary: 'Joindre le scan du diplôme présenté (un seul, non remplaçable)' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: JoindreScanDto })
  @ApiResponse({ status: 200, type: AuthentificationDetailDto })
  @ApiResponse({ status: 404, description: 'Demande, ou fichier parmi vos dépôts, introuvable' })
  @ApiResponse({ status: 409, description: 'Scan déjà joint, demande close, ou modifiée entre-temps' })
  @ApiResponse({ status: 422, description: 'Fichier déposé pour un autre objet' })
  joindreScan(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: JoindreScanDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<AuthentificationDetailDto> {
    return this.authentifications.joindreScan(id, dto, user);
  }

  @Get(':id/comparaison')
  @UseGuards(InstructionAuthentificationGuard)
  @ApiOperation({
    summary: 'Comparer avec le diplôme délivré',
    description:
      'Par le numéro lu, ou avec le diplôme choisi. Champ par champ, sans tenir compte de la casse, des ' +
      'accents ni de la ponctuation. La plateforme signale les écarts, elle ne conclut pas. Consultation ' +
      'journalisée.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: ComparaisonAuthentificationDto })
  @ApiResponse({ status: 404, description: 'Demande ou diplôme signé introuvable' })
  comparer(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: ComparaisonQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<ComparaisonAuthentificationDto> {
    return this.authentifications.comparaison(id, query.diplomeId, user);
  }

  @Post(':id/conclusion')
  @HttpCode(200)
  @UseGuards(InstructionAuthentificationGuard)
  @ApiOperation({
    summary: 'Conclure : authentique, faux, falsifié ou dénaturé (définitif)',
    description:
      'Hors « faux », le diplôme d’origine est désigné : diplôme de la plateforme, ou référence au ' +
      'registre papier. Motif obligatoire sauf pour un diplôme authentique sans écart.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: ConclureAuthentificationDto })
  @ApiResponse({ status: 200, type: AuthentificationDetailDto })
  @ApiResponse({ status: 404, description: 'Demande ou diplôme signé introuvable' })
  @ApiResponse({ status: 409, description: 'Demande déjà close, ou modifiée entre-temps' })
  @ApiResponse({
    status: 422,
    description: 'Origine ou motif manquant, ou diplôme annulé, révoqué ou non délivré déclaré authentique',
  })
  conclure(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ConclureAuthentificationDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<AuthentificationDetailDto> {
    return this.authentifications.conclure(id, dto, user);
  }

  @Post(':id/classement')
  @HttpCode(200)
  @UseGuards(InstructionAuthentificationGuard)
  @ApiOperation({ summary: 'Classer la demande sans suite (motif obligatoire), sans résultat' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: ClasserAuthentificationDto })
  @ApiResponse({ status: 200, type: AuthentificationDetailDto })
  @ApiResponse({ status: 409, description: 'Demande déjà close, ou modifiée entre-temps' })
  classer(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ClasserAuthentificationDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<AuthentificationDetailDto> {
    return this.authentifications.classer(id, dto, user);
  }
}
