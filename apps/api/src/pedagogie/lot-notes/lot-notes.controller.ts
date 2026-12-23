import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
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
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { LotNotesService } from './lot-notes.service';
import { CreateLotNotesDto } from './dto/create-lot-notes.dto';
import { ListLotNotesQueryDto } from './dto/list-lot-notes-query.dto';
import {
  LotNotesDetailResponseDto,
  LotNotesResponseDto,
  PaginatedLotNotesResponseDto,
} from './dto/lot-notes.response.dto';

/**
 * Lots de notes du circuit de validation (N-01) : création et lecture
 * seulement. Aucune route de transition (approbation, rejet, renvoi) : elles
 * relèvent de N-03 et attendent la décision D-02 (étapes et rôles par étape).
 *
 * Lecture ouverte aux rôles qui interviennent (ou interviendront) dans le
 * circuit d'après le diagnostic : ENSEIGNANT (ses lots seulement),
 * CHEF_DEPARTEMENT (lots des filières de son périmètre, B-03), DGA_ETUDES,
 * DIRECTEUR_GENERAL, ADMIN. Choix provisoire, à revoir avec les rôles par
 * étape (D-02).
 */
@ApiTags('Pédagogie — Lots de notes (circuit de validation)')
@ApiBearerAuth('JWT')
@Roles('ADMIN')
@Controller({ path: 'lots-notes', version: '1' })
export class LotNotesController {
  constructor(private readonly lotNotesService: LotNotesService) {}

  // ── POST /api/v1/lots-notes ──────────────────────────────────────────────

  @Post()
  @Roles('ADMIN', 'ENSEIGNANT')
  @ApiOperation({
    summary: 'Créer un lot de notes à l’étape SAISIE_ENSEIGNANT',
    description:
      'Un lot regroupe les notes d’un cours-classe pour une année universitaire et une session. ' +
      'Seul l’enseignant titulaire du cours (ou un ADMIN) peut le créer.',
  })
  @ApiBody({ type: CreateLotNotesDto })
  @ApiResponse({ status: 201, type: LotNotesResponseDto })
  @ApiResponse({ status: 403, description: 'Enseignant non titulaire du cours' })
  @ApiResponse({ status: 404, description: 'CoursClasse ou année universitaire introuvable' })
  @ApiResponse({
    status: 409,
    description: 'Cours non approuvé, ou lot déjà existant pour ce cours-classe, cette année et cette session',
  })
  create(
    @Body() dto: CreateLotNotesDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<LotNotesResponseDto> {
    return this.lotNotesService.create(dto, user);
  }

  // ── GET /api/v1/lots-notes ───────────────────────────────────────────────

  @Get()
  @Roles('ADMIN', 'DGA_ETUDES', 'CHEF_DEPARTEMENT', 'DIRECTEUR_GENERAL', 'ENSEIGNANT')
  @ApiOperation({
    summary: 'Lister les lots de notes, filtrables par étape, cours-classe, département, année, session',
    description:
      'Un appelant ENSEIGNANT ne voit que les lots de ses propres cours ; un CHEF_DEPARTEMENT, ' +
      'que ceux des filières de son périmètre (B-03).',
  })
  @ApiResponse({ status: 200, type: PaginatedLotNotesResponseDto })
  findAll(
    @Query() query: ListLotNotesQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<PaginatedLotNotesResponseDto> {
    return this.lotNotesService.findAll(query, user);
  }

  // ── GET /api/v1/lots-notes/:id ───────────────────────────────────────────

  @Get(':id')
  @Roles('ADMIN', 'DGA_ETUDES', 'CHEF_DEPARTEMENT', 'DIRECTEUR_GENERAL', 'ENSEIGNANT')
  @ApiOperation({ summary: 'Récupérer un lot de notes avec l’historique de ses décisions' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: LotNotesDetailResponseDto })
  @ApiResponse({
    status: 404,
    description: 'Lot introuvable (ou lot d’un autre enseignant, ou hors périmètre)',
  })
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<LotNotesDetailResponseDto> {
    return this.lotNotesService.findOne(id, user);
  }
}
