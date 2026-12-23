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
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { ROLE_ECRITURE_REFERENTIELS, ROLES_LECTURE_REFERENTIELS } from '../academic.roles';
import { CreateFiliereDto } from './dto/create-filiere.dto';
import { FiliereResponseDto, PaginatedFiliereResponseDto } from './dto/filiere.response.dto';
import { ListFiliereQueryDto } from './dto/list-filiere-query.dto';
import { UpdateFiliereDto } from './dto/update-filiere.dto';
import { FiliereService } from './filiere.service';

@ApiTags('Référentiels académiques — Filières')
@ApiBearerAuth('JWT')
@Roles(...ROLES_LECTURE_REFERENTIELS)
@Controller({ path: 'filieres', version: '1' })
export class FiliereController {
  constructor(private readonly filiereService: FiliereService) {}

  // ── GET /api/v1/filieres ─────────────────────────────────────────────────

  @Get()
  @ApiOperation({
    summary: 'Lister les filières (paginé, filtrable par département ou section)',
    description:
      'Un CHEF_DEPARTEMENT ne voit que les filières de son département ou de ses sections ' +
      '(périmètre B-03).',
  })
  @ApiResponse({ status: 200, type: PaginatedFiliereResponseDto })
  findAll(
    @Query() query: ListFiliereQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<PaginatedFiliereResponseDto> {
    return this.filiereService.findAll(query, user);
  }

  // ── GET /api/v1/filieres/:id ─────────────────────────────────────────────

  @Get(':id')
  @ApiOperation({ summary: 'Récupérer une filière par UUID' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: FiliereResponseDto })
  @ApiResponse({ status: 404, description: 'Filière introuvable ou hors périmètre' })
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<FiliereResponseDto> {
    return this.filiereService.findOne(id, user);
  }

  // ── POST /api/v1/filieres ────────────────────────────────────────────────

  @Post()
  @Roles(ROLE_ECRITURE_REFERENTIELS)
  @ApiOperation({ summary: 'Créer une filière' })
  @ApiBody({ type: CreateFiliereDto })
  @ApiResponse({ status: 201, type: FiliereResponseDto })
  @ApiResponse({ status: 404, description: 'Département ou section introuvable' })
  @ApiResponse({
    status: 409,
    description: 'Code de filière déjà utilisé, ou section désactivée ou d\'un autre département',
  })
  create(
    @Body() dto: CreateFiliereDto,
    @CurrentUser('id') actorId: string,
  ): Promise<FiliereResponseDto> {
    return this.filiereService.create(dto, actorId);
  }

  // ── PATCH /api/v1/filieres/:id ───────────────────────────────────────────

  @Patch(':id')
  @Roles(ROLE_ECRITURE_REFERENTIELS)
  @ApiOperation({ summary: 'Modifier une filière' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: UpdateFiliereDto })
  @ApiResponse({ status: 200, type: FiliereResponseDto })
  @ApiResponse({ status: 404, description: 'Filière, département ou section introuvable' })
  @ApiResponse({
    status: 409,
    description: 'Code de filière déjà utilisé, ou section désactivée ou d\'un autre département',
  })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateFiliereDto,
    @CurrentUser('id') actorId: string,
  ): Promise<FiliereResponseDto> {
    return this.filiereService.update(id, dto, actorId);
  }

  // ── DELETE /api/v1/filieres/:id ──────────────────────────────────────────

  @Delete(':id')
  @Roles(ROLE_ECRITURE_REFERENTIELS)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Supprimer une filière',
    description: 'Refusé si des classes sont encore rattachées à la filière.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 204, description: 'Filière supprimée' })
  @ApiResponse({ status: 404, description: 'Filière introuvable' })
  @ApiResponse({ status: 409, description: 'Filière encore référencée par des classes' })
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') actorId: string,
  ): Promise<void> {
    return this.filiereService.remove(id, actorId);
  }
}
