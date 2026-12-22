import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { CreateLocalDto } from './dto/create-local.dto';
import { ListLocalQueryDto } from './dto/list-local-query.dto';
import { LocalResponseDto, PaginatedLocalResponseDto } from './dto/local.response.dto';
import { UpdateLocalDto } from './dto/update-local.dto';
import { LocalService } from './local.service';
import { ROLE_ECRITURE_LOCAUX } from './locaux.roles';

/**
 * Référentiel des locaux (chantier B-08).
 *
 * Aucun `@Roles()` au niveau de la classe : les lectures sont ouvertes à tout
 * utilisateur authentifié (le `JwtAuthGuard` global reste appliqué), les
 * écritures sont restreintes route par route.
 */
@ApiTags('Référentiel des locaux')
@ApiBearerAuth('JWT')
@Controller({ path: 'locaux', version: '1' })
export class LocalController {
  constructor(private readonly localService: LocalService) {}

  // ── GET /api/v1/locaux ───────────────────────────────────────────────────

  @Get()
  @ApiOperation({
    summary: 'Lister les locaux (paginé, trié par bâtiment puis code)',
    description: 'Accessible à tout utilisateur authentifié.',
  })
  @ApiResponse({ status: 200, type: PaginatedLocalResponseDto })
  findAll(@Query() query: ListLocalQueryDto): Promise<PaginatedLocalResponseDto> {
    return this.localService.findAll(query);
  }

  // ── GET /api/v1/locaux/:id ───────────────────────────────────────────────

  @Get(':id')
  @ApiOperation({
    summary: 'Récupérer un local par UUID',
    description: 'Accessible à tout utilisateur authentifié.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: LocalResponseDto })
  @ApiResponse({ status: 404, description: 'Local introuvable' })
  findOne(@Param('id', ParseUUIDPipe) id: string): Promise<LocalResponseDto> {
    return this.localService.findOne(id);
  }

  // ── POST /api/v1/locaux ──────────────────────────────────────────────────

  @Post()
  @Roles(ROLE_ECRITURE_LOCAUX)
  @ApiOperation({ summary: 'Créer un local', description: 'Le local est créé actif.' })
  @ApiBody({ type: CreateLocalDto })
  @ApiResponse({ status: 201, type: LocalResponseDto })
  @ApiResponse({ status: 403, description: 'Rôle ADMIN requis' })
  @ApiResponse({ status: 409, description: 'Code de local déjà utilisé' })
  create(
    @Body() dto: CreateLocalDto,
    @CurrentUser('id') actorId: string,
  ): Promise<LocalResponseDto> {
    return this.localService.create(dto, actorId);
  }

  // ── PATCH /api/v1/locaux/:id ─────────────────────────────────────────────

  @Patch(':id')
  @Roles(ROLE_ECRITURE_LOCAUX)
  @ApiOperation({
    summary: 'Modifier, désactiver ou réactiver un local',
    description:
      'Il n\'existe pas de suppression : un local qui n\'est plus utilisé est désactivé ' +
      '(`actif: false`), pour ne jamais casser l\'historique des interventions.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: UpdateLocalDto })
  @ApiResponse({ status: 200, type: LocalResponseDto })
  @ApiResponse({ status: 403, description: 'Rôle ADMIN requis' })
  @ApiResponse({ status: 404, description: 'Local introuvable' })
  @ApiResponse({ status: 409, description: 'Code de local déjà utilisé' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateLocalDto,
    @CurrentUser('id') actorId: string,
  ): Promise<LocalResponseDto> {
    return this.localService.update(id, dto, actorId);
  }
}
