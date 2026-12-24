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
import type { AuthenticatedUser } from '../auth/interfaces/auth.interfaces';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { EcritureCourrierGuard, LectureCourrierGuard } from './courrier.guards';
import { CourrierService } from './courrier.service';
import {
  AjouterPieceCourrierDto,
  AnnulerCourrierDto,
  CorrigerCourrierDto,
  CourrierDetailDto,
  CourrierResponseDto,
  CreerCourrierDto,
  ListCourriersQueryDto,
  PaginatedCourriersResponseDto,
  PieceCourrierDto,
  RubriquesCourrierResponseDto,
} from './dto/courrier.dto';

/**
 * Registres du Secrétariat central (chantier C-01) : courrier arrivé,
 * courrier départ, actes de la DG. Rôles configurables
 * (`COURRIER_ROLES_ECRITURE`, `COURRIER_ROLES_LECTURE`) : gardes dédiées,
 * `@Roles()` vide.
 */
@ApiTags('Secrétariat central — Registres du courrier')
@ApiBearerAuth('JWT')
@Roles()
@ApiResponse({ status: 403, description: 'Rôle non autorisé' })
@Controller({ path: 'courriers', version: '1' })
export class CourrierController {
  constructor(private readonly courrier: CourrierService) {}

  @Post()
  @UseGuards(EcritureCourrierGuard)
  @ApiOperation({
    summary: 'Enregistrer un courrier arrivé, un courrier départ ou un acte de la DG',
    description: 'Le numéro est attribué par le registre de numérotation du registre (B-06), jamais saisi.',
  })
  @ApiBody({ type: CreerCourrierDto })
  @ApiResponse({ status: 201, type: CourrierResponseDto })
  @ApiResponse({
    status: 400,
    description: 'Rubrique inconnue, correspondant ou numéro d’origine incohérent',
  })
  @ApiResponse({ status: 409, description: 'Registre de numérotation absent ou inactif' })
  creer(@Body() dto: CreerCourrierDto, @CurrentUser() user: AuthenticatedUser): Promise<CourrierResponseDto> {
    return this.courrier.creer(dto, user);
  }

  @Get()
  @UseGuards(LectureCourrierGuard)
  @ApiOperation({ summary: 'Consulter les registres (filtres, recherche, paginé)' })
  @ApiResponse({ status: 200, type: PaginatedCourriersResponseDto })
  lister(@Query() query: ListCourriersQueryDto): Promise<PaginatedCourriersResponseDto> {
    return this.courrier.lister(query);
  }

  @Get('rubriques')
  @UseGuards(LectureCourrierGuard)
  @ApiOperation({ summary: 'Rubriques du chrono proposées à la saisie (configuration)' })
  @ApiResponse({ status: 200, type: RubriquesCourrierResponseDto })
  rubriques(): RubriquesCourrierResponseDto {
    return this.courrier.rubriques();
  }

  @Get(':id')
  @UseGuards(LectureCourrierGuard)
  @ApiOperation({ summary: 'Détail d’un enregistrement, ses pièces et l’historique des corrections' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: CourrierDetailDto })
  @ApiResponse({ status: 404, description: 'Courrier introuvable' })
  detail(@Param('id', ParseUUIDPipe) id: string): Promise<CourrierDetailDto> {
    return this.courrier.detail(id);
  }

  @Patch(':id')
  @UseGuards(EcritureCourrierGuard)
  @ApiOperation({ summary: 'Corriger un enregistrement (motif obligatoire, historique conservé)' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: CorrigerCourrierDto })
  @ApiResponse({ status: 200, type: CourrierDetailDto })
  @ApiResponse({ status: 409, description: 'Courrier annulé ou modifié entre-temps' })
  corriger(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CorrigerCourrierDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<CourrierDetailDto> {
    return this.courrier.corriger(id, dto, user);
  }

  @Post(':id/annulation')
  @HttpCode(200)
  @UseGuards(EcritureCourrierGuard)
  @ApiOperation({ summary: 'Annuler un enregistrement erroné (le numéro n’est jamais réutilisé)' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: AnnulerCourrierDto })
  @ApiResponse({ status: 200, type: CourrierResponseDto })
  @ApiResponse({ status: 409, description: 'Déjà annulé ou modifié entre-temps' })
  annuler(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AnnulerCourrierDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<CourrierResponseDto> {
    return this.courrier.annuler(id, dto, user);
  }

  @Post(':id/pieces')
  @UseGuards(EcritureCourrierGuard)
  @ApiOperation({
    summary: 'Joindre un scan déposé par POST /fichiers (entity=Courrier, entityId=identifiant du courrier)',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: AjouterPieceCourrierDto })
  @ApiResponse({ status: 201, type: PieceCourrierDto })
  @ApiResponse({ status: 409, description: 'Courrier annulé ou fichier déjà joint' })
  @ApiResponse({ status: 422, description: 'Fichier non déposé pour ce courrier' })
  ajouterPiece(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AjouterPieceCourrierDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<PieceCourrierDto> {
    return this.courrier.ajouterPiece(id, dto, user);
  }
}
