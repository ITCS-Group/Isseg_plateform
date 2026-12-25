import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { PaginationDto } from '../../common/dto/pagination.dto';
import {
  PaginatedAnneeCoursClasseResponseDto,
  PaginatedEtudiantFeuilleResponseDto,
} from './dto/feuille-notes.response.dto';
import { ListFeuilleNotesQueryDto } from './dto/list-feuille-notes-query.dto';
import { FeuilleNotesService } from './feuille-notes.service';

@ApiTags('Pédagogie — Feuille de notes')
@ApiBearerAuth('JWT')
@Roles('ENSEIGNANT')
@Controller({ path: 'cours-classes', version: '1' })
export class FeuilleNotesController {
  constructor(private readonly feuilleNotes: FeuilleNotesService) {}

  // ── GET /api/v1/cours-classes/:id/annees ─────────────────────────────────

  @Get(':id/annees')
  @ApiOperation({
    summary: 'Lister les années universitaires où l’enseignant peut saisir des notes pour ce cours',
    description:
      'Réservé au titulaire du cours. Années où la classe a des inscrits actifs, ou un lot de notes pour ce cours.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: PaginatedAnneeCoursClasseResponseDto })
  @ApiResponse({ status: 403, description: 'Pas le titulaire du cours' })
  @ApiResponse({ status: 404, description: 'Association introuvable' })
  annees(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: PaginationDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<PaginatedAnneeCoursClasseResponseDto> {
    return this.feuilleNotes.annees(id, query, user);
  }

  // ── GET /api/v1/cours-classes/:id/etudiants ──────────────────────────────

  @Get(':id/etudiants')
  @ApiOperation({
    summary: 'Lister les étudiants de la classe avec leurs notes dans ce cours',
    description: 'Réservé au titulaire du cours. Consultation journalisée.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: PaginatedEtudiantFeuilleResponseDto })
  @ApiResponse({ status: 400, description: 'Année universitaire absente ou invalide' })
  @ApiResponse({ status: 403, description: 'Pas le titulaire du cours' })
  @ApiResponse({ status: 404, description: 'Association introuvable' })
  etudiants(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: ListFeuilleNotesQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<PaginatedEtudiantFeuilleResponseDto> {
    return this.feuilleNotes.etudiants(id, query, user);
  }
}
