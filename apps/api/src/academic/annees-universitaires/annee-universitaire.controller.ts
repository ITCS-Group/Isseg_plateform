import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { ROLE_ECRITURE_REFERENTIELS, ROLES_LECTURE_REFERENTIELS } from '../academic.roles';
import { AnneeUniversitaireService } from './annee-universitaire.service';
import {
  AnneeUniversitaireResponseDto,
  PaginatedAnneeUniversitaireResponseDto,
} from './dto/annee-universitaire.response.dto';
import { CreateAnneeUniversitaireDto } from './dto/create-annee-universitaire.dto';
import { ListAnneeUniversitaireQueryDto } from './dto/list-annee-universitaire-query.dto';
import { UpdateAnneeUniversitaireDto } from './dto/update-annee-universitaire.dto';

@ApiTags('Référentiels académiques — Années universitaires')
@ApiBearerAuth('JWT')
@Roles(...ROLES_LECTURE_REFERENTIELS)
@Controller({ path: 'annees-universitaires', version: '1' })
export class AnneeUniversitaireController {
  constructor(private readonly anneeService: AnneeUniversitaireService) {}

  // ── GET /api/v1/annees-universitaires ────────────────────────────────────

  @Get()
  @ApiOperation({ summary: 'Lister les années universitaires (paginé, plus récente d\'abord)' })
  @ApiResponse({ status: 200, type: PaginatedAnneeUniversitaireResponseDto })
  findAll(
    @Query() query: ListAnneeUniversitaireQueryDto,
  ): Promise<PaginatedAnneeUniversitaireResponseDto> {
    return this.anneeService.findAll(query);
  }

  // ── GET /api/v1/annees-universitaires/:id ────────────────────────────────

  @Get(':id')
  @ApiOperation({ summary: 'Récupérer une année universitaire par UUID' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: AnneeUniversitaireResponseDto })
  @ApiResponse({ status: 404, description: 'Année universitaire introuvable' })
  findOne(@Param('id', ParseUUIDPipe) id: string): Promise<AnneeUniversitaireResponseDto> {
    return this.anneeService.findOne(id);
  }

  // ── POST /api/v1/annees-universitaires ───────────────────────────────────

  @Post()
  @Roles(ROLE_ECRITURE_REFERENTIELS)
  @ApiOperation({
    summary: 'Créer une année universitaire',
    description: 'L\'année est créée inactive ; utiliser la route d\'activation pour la rendre active.',
  })
  @ApiBody({ type: CreateAnneeUniversitaireDto })
  @ApiResponse({ status: 201, type: AnneeUniversitaireResponseDto })
  @ApiResponse({ status: 400, description: 'Date de fin antérieure ou égale à la date de début' })
  @ApiResponse({ status: 409, description: 'Libellé déjà utilisé' })
  create(
    @Body() dto: CreateAnneeUniversitaireDto,
    @CurrentUser('id') actorId: string,
  ): Promise<AnneeUniversitaireResponseDto> {
    return this.anneeService.create(dto, actorId);
  }

  // ── PATCH /api/v1/annees-universitaires/:id ──────────────────────────────

  @Patch(':id')
  @Roles(ROLE_ECRITURE_REFERENTIELS)
  @ApiOperation({ summary: 'Modifier le libellé ou les dates d\'une année universitaire' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: UpdateAnneeUniversitaireDto })
  @ApiResponse({ status: 200, type: AnneeUniversitaireResponseDto })
  @ApiResponse({ status: 400, description: 'Date de fin antérieure ou égale à la date de début' })
  @ApiResponse({ status: 404, description: 'Année universitaire introuvable' })
  @ApiResponse({ status: 409, description: 'Libellé déjà utilisé' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateAnneeUniversitaireDto,
    @CurrentUser('id') actorId: string,
  ): Promise<AnneeUniversitaireResponseDto> {
    return this.anneeService.update(id, dto, actorId);
  }

  // ── POST /api/v1/annees-universitaires/:id/activer ───────────────────────

  @Post(':id/activer')
  @Roles(ROLE_ECRITURE_REFERENTIELS)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Activer une année universitaire',
    description:
      'Désactive toutes les autres années et active celle-ci dans une même transaction : ' +
      'une seule année est active à la fois.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: AnneeUniversitaireResponseDto })
  @ApiResponse({ status: 404, description: 'Année universitaire introuvable' })
  activer(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') actorId: string,
  ): Promise<AnneeUniversitaireResponseDto> {
    return this.anneeService.activer(id, actorId);
  }

  // ── DELETE /api/v1/annees-universitaires/:id ─────────────────────────────

  @Delete(':id')
  @Roles(ROLE_ECRITURE_REFERENTIELS)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Supprimer une année universitaire',
    description:
      'Refusé pour l\'année active, ou si l\'année porte des inscriptions, frais de scolarité, ' +
      'dossiers d\'inscription ou abandons.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 204, description: 'Année universitaire supprimée' })
  @ApiResponse({ status: 404, description: 'Année universitaire introuvable' })
  @ApiResponse({ status: 409, description: 'Année active ou encore référencée' })
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') actorId: string,
  ): Promise<void> {
    return this.anneeService.remove(id, actorId);
  }
}
