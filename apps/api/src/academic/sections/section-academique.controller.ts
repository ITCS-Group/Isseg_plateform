import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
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
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { ROLES_ECRITURE_SECTIONS, ROLES_LECTURE_SECTIONS } from '../academic.roles';
import { CreateSectionAcademiqueDto } from './dto/create-section-academique.dto';
import { DesignerChefSectionDto } from './dto/designer-chef-section.dto';
import { ListSectionAcademiqueQueryDto } from './dto/list-section-academique-query.dto';
import {
  PaginatedSectionAcademiqueResponseDto,
  SectionAcademiqueResponseDto,
} from './dto/section-academique.response.dto';
import { UpdateSectionAcademiqueDto } from './dto/update-section-academique.dto';
import { SectionAcademiqueService } from './section-academique.service';

const LECTURE = ROLES_LECTURE_SECTIONS.join(', ');
const ECRITURE = ROLES_ECRITURE_SECTIONS.join(' ou ');

/**
 * Sections académiques (chantier B-03).
 *
 * Les rôles de lecture sont posés sur la classe ; les écritures les
 * remplacent route par route (le `RolesGuard` retient le `@Roles()` le plus
 * proche). Aucune route de suppression : une section se désactive.
 */
@ApiTags('Référentiels académiques — Sections')
@ApiBearerAuth('JWT')
@Roles(...ROLES_LECTURE_SECTIONS)
@Controller({ path: 'sections', version: '1' })
export class SectionAcademiqueController {
  constructor(private readonly sectionService: SectionAcademiqueService) {}

  // ── GET /api/v1/sections ─────────────────────────────────────────────────

  @Get()
  @ApiOperation({
    summary: 'Lister les sections académiques (paginé, trié par code)',
    description:
      `Rôles : ${LECTURE}. Filtres : département, \`operationnelle\`, \`actif\`, recherche \`q\` ` +
      'sur le code ou le libellé. CHEF_DEPARTEMENT, CHEF_SECTION et SECRETAIRE_DEPARTEMENT ne ' +
      'voient que les sections de leur périmètre.',
  })
  @ApiResponse({ status: 200, type: PaginatedSectionAcademiqueResponseDto })
  @ApiResponse({ status: 403, description: 'Rôle non autorisé' })
  findAll(
    @Query() query: ListSectionAcademiqueQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<PaginatedSectionAcademiqueResponseDto> {
    return this.sectionService.findAll(query, user);
  }

  // ── GET /api/v1/sections/:id ─────────────────────────────────────────────

  @Get(':id')
  @ApiOperation({
    summary: 'Récupérer une section académique par UUID',
    description: `Rôles : ${LECTURE}. Une section hors du périmètre de l'appelant répond 404.`,
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: SectionAcademiqueResponseDto })
  @ApiResponse({ status: 403, description: 'Rôle non autorisé' })
  @ApiResponse({ status: 404, description: 'Section introuvable ou hors périmètre' })
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<SectionAcademiqueResponseDto> {
    return this.sectionService.findOne(id, user);
  }

  // ── POST /api/v1/sections ────────────────────────────────────────────────

  @Post()
  @Roles(...ROLES_ECRITURE_SECTIONS)
  @ApiOperation({
    summary: 'Créer une section académique rattachée à un département',
    description: 'La section est créée active, sans chef de section.',
  })
  @ApiBody({ type: CreateSectionAcademiqueDto })
  @ApiResponse({ status: 201, type: SectionAcademiqueResponseDto })
  @ApiResponse({ status: 403, description: `Rôle requis : ${ECRITURE}` })
  @ApiResponse({ status: 404, description: 'Département introuvable' })
  @ApiResponse({ status: 409, description: 'Code de section déjà utilisé' })
  create(
    @Body() dto: CreateSectionAcademiqueDto,
    @CurrentUser('id') actorId: string,
  ): Promise<SectionAcademiqueResponseDto> {
    return this.sectionService.create(dto, actorId);
  }

  // ── PATCH /api/v1/sections/:id ───────────────────────────────────────────

  @Patch(':id')
  @Roles(...ROLES_ECRITURE_SECTIONS)
  @ApiOperation({
    summary: 'Modifier, désactiver ou réactiver une section académique',
    description:
      'Il n\'existe pas de suppression : une section fermée passe à `actif: false`. Le ' +
      'changement de département est refusé si des filières sont rattachées à la section.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: UpdateSectionAcademiqueDto })
  @ApiResponse({ status: 200, type: SectionAcademiqueResponseDto })
  @ApiResponse({ status: 403, description: `Rôle requis : ${ECRITURE}` })
  @ApiResponse({ status: 404, description: 'Section ou département introuvable' })
  @ApiResponse({
    status: 409,
    description: 'Code déjà utilisé, ou changement de département d\'une section portant des filières',
  })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateSectionAcademiqueDto,
    @CurrentUser('id') actorId: string,
  ): Promise<SectionAcademiqueResponseDto> {
    return this.sectionService.update(id, dto, actorId);
  }

  // ── PUT /api/v1/sections/:id/chef-section ────────────────────────────────

  @Put(':id/chef-section')
  @Roles(...ROLES_ECRITURE_SECTIONS)
  @ApiOperation({
    summary: 'Désigner (ou remplacer) le chef d\'une section académique',
    description: 'Le chef doit être une fiche du personnel active ; la section doit être active.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: DesignerChefSectionDto })
  @ApiResponse({ status: 200, type: SectionAcademiqueResponseDto })
  @ApiResponse({ status: 403, description: `Rôle requis : ${ECRITURE}` })
  @ApiResponse({ status: 404, description: 'Section ou fiche du personnel introuvable' })
  @ApiResponse({ status: 409, description: 'Fiche du personnel ou section désactivée' })
  designerChef(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DesignerChefSectionDto,
    @CurrentUser('id') actorId: string,
  ): Promise<SectionAcademiqueResponseDto> {
    return this.sectionService.designerChef(id, dto.personnelId, actorId);
  }

  // ── DELETE /api/v1/sections/:id/chef-section ─────────────────────────────

  @Delete(':id/chef-section')
  @Roles(...ROLES_ECRITURE_SECTIONS)
  @ApiOperation({
    summary: 'Retirer le chef d\'une section académique',
    description: 'Seule la désignation est retirée : la section et la fiche du personnel restent.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: SectionAcademiqueResponseDto })
  @ApiResponse({ status: 403, description: `Rôle requis : ${ECRITURE}` })
  @ApiResponse({ status: 404, description: 'Section introuvable' })
  retirerChef(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') actorId: string,
  ): Promise<SectionAcademiqueResponseDto> {
    return this.sectionService.retirerChef(id, actorId);
  }
}
