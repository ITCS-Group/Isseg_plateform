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
import { DepartementService } from './departement.service';
import { CreateDepartementDto } from './dto/create-departement.dto';
import {
  DepartementResponseDto,
  PaginatedDepartementResponseDto,
} from './dto/departement.response.dto';
import { ListDepartementQueryDto } from './dto/list-departement-query.dto';
import { UpdateDepartementDto } from './dto/update-departement.dto';

@ApiTags('Référentiels académiques — Départements')
@ApiBearerAuth('JWT')
@Roles(...ROLES_LECTURE_REFERENTIELS)
@Controller({ path: 'departements', version: '1' })
export class DepartementController {
  constructor(private readonly departementService: DepartementService) {}

  // ── GET /api/v1/departements ─────────────────────────────────────────────

  @Get()
  @ApiOperation({
    summary: 'Lister les départements (paginé)',
    description: 'Un CHEF_DEPARTEMENT ne voit que le département qu\'il dirige (périmètre B-03).',
  })
  @ApiResponse({ status: 200, type: PaginatedDepartementResponseDto })
  findAll(
    @Query() query: ListDepartementQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<PaginatedDepartementResponseDto> {
    return this.departementService.findAll(query, user);
  }

  // ── GET /api/v1/departements/:id ─────────────────────────────────────────

  @Get(':id')
  @ApiOperation({ summary: 'Récupérer un département par UUID' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: DepartementResponseDto })
  @ApiResponse({ status: 404, description: 'Département introuvable ou hors périmètre' })
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<DepartementResponseDto> {
    return this.departementService.findOne(id, user);
  }

  // ── POST /api/v1/departements ────────────────────────────────────────────

  @Post()
  @Roles(ROLE_ECRITURE_REFERENTIELS)
  @ApiOperation({ summary: 'Créer un département' })
  @ApiBody({ type: CreateDepartementDto })
  @ApiResponse({ status: 201, type: DepartementResponseDto })
  @ApiResponse({ status: 404, description: 'Personnel directeur introuvable' })
  @ApiResponse({
    status: 409,
    description: 'Code déjà utilisé, ou personnel dirigeant déjà un autre département',
  })
  create(
    @Body() dto: CreateDepartementDto,
    @CurrentUser('id') actorId: string,
  ): Promise<DepartementResponseDto> {
    return this.departementService.create(dto, actorId);
  }

  // ── PATCH /api/v1/departements/:id ───────────────────────────────────────

  @Patch(':id')
  @Roles(ROLE_ECRITURE_REFERENTIELS)
  @ApiOperation({ summary: 'Modifier un département' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: UpdateDepartementDto })
  @ApiResponse({ status: 200, type: DepartementResponseDto })
  @ApiResponse({ status: 404, description: 'Département ou personnel directeur introuvable' })
  @ApiResponse({
    status: 409,
    description: 'Code déjà utilisé, ou personnel dirigeant déjà un autre département',
  })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateDepartementDto,
    @CurrentUser('id') actorId: string,
  ): Promise<DepartementResponseDto> {
    return this.departementService.update(id, dto, actorId);
  }

  // ── DELETE /api/v1/departements/:id ──────────────────────────────────────

  @Delete(':id')
  @Roles(ROLE_ECRITURE_REFERENTIELS)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Supprimer un département',
    description: 'Refusé si des filières ou des personnels sont encore rattachés au département.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 204, description: 'Département supprimé' })
  @ApiResponse({ status: 404, description: 'Département introuvable' })
  @ApiResponse({ status: 409, description: 'Département encore référencé' })
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') actorId: string,
  ): Promise<void> {
    return this.departementService.remove(id, actorId);
  }
}
