import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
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
import { EpreuveService } from './epreuve.service';
import { CreateEpreuveDto } from './dto/create-epreuve.dto';
import { ListEpreuveQueryDto } from './dto/list-epreuve-query.dto';
import { EpreuveResponseDto, PaginatedEpreuveResponseDto } from './dto/epreuve.response.dto';

@ApiTags('Pédagogie — Épreuves')
@ApiBearerAuth('JWT')
@Roles('ADMIN')
@Controller({ path: 'epreuves', version: '1' })
export class EpreuveController {
  constructor(private readonly epreuveService: EpreuveService) {}

  // ── GET /api/v1/epreuves ─────────────────────────────────────────────────

  @Get()
  @Roles('ADMIN', 'DGA_ETUDES', 'CHEF_DEPARTEMENT', 'ENSEIGNANT')
  @ApiOperation({
    summary: 'Lister les épreuves, filtrables par cours/classe et/ou type',
    description:
      'Un CHEF_DEPARTEMENT ne voit que les épreuves des cours-classes des filières de son ' +
      'périmètre (B-03).',
  })
  @ApiResponse({ status: 200, type: PaginatedEpreuveResponseDto })
  findAll(
    @Query() query: ListEpreuveQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<PaginatedEpreuveResponseDto> {
    return this.epreuveService.findAll(query, user);
  }

  // ── POST /api/v1/epreuves ────────────────────────────────────────────────

  @Post()
  @Roles('ADMIN', 'DGA_ETUDES', 'ENSEIGNANT')
  @ApiOperation({ summary: 'Créer une épreuve pour un CoursClasse' })
  @ApiBody({ type: CreateEpreuveDto })
  @ApiResponse({ status: 201, type: EpreuveResponseDto })
  @ApiResponse({ status: 404, description: 'CoursClasse introuvable' })
  @ApiResponse({ status: 409, description: 'Cours non approuvé' })
  create(
    @Body() dto: CreateEpreuveDto,
    @CurrentUser('id') actorId: string,
  ): Promise<EpreuveResponseDto> {
    return this.epreuveService.create(dto, actorId);
  }

  // ── GET /api/v1/epreuves/:id ─────────────────────────────────────────────

  @Get(':id')
  @Roles('ADMIN', 'DGA_ETUDES', 'CHEF_DEPARTEMENT', 'ENSEIGNANT')
  @ApiOperation({ summary: 'Récupérer une épreuve par UUID' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: EpreuveResponseDto })
  @ApiResponse({ status: 404, description: 'Épreuve introuvable ou hors périmètre' })
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<EpreuveResponseDto> {
    return this.epreuveService.findOne(id, user);
  }

  // ── DELETE /api/v1/epreuves/:id ──────────────────────────────────────────

  @Delete(':id')
  @Roles('ADMIN', 'ENSEIGNANT')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Supprimer une épreuve',
    description:
      'L’enseignant ne supprime que les épreuves des cours dont il est titulaire. ' +
      'Échoue si des notes étudiant sont encore rattachées à cette épreuve.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 204, description: 'Épreuve supprimée' })
  @ApiResponse({ status: 403, description: 'Enseignant non titulaire du cours' })
  @ApiResponse({ status: 404, description: 'Épreuve introuvable' })
  @ApiResponse({ status: 409, description: 'Notes encore rattachées à cette épreuve' })
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<void> {
    return this.epreuveService.remove(id, user);
  }
}
