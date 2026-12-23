import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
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
import { PaginationDto } from '../../common/dto/pagination.dto';
import {
  DemandeurCorrectionNotesGuard,
  DecideurCorrectionNotesGuard,
  LecteurCorrectionNotesGuard,
} from './correction-notes.guards';
import { CorrectionNotesService } from './correction-notes.service';
import {
  DeciderCorrectionNotesDto,
  DemanderCorrectionNotesDto,
  ListCorrectionsLotQueryDto,
} from './dto/correction-notes.dto';
import {
  CorrectionNotesResponseDto,
  PaginatedCorrectionsNotesResponseDto,
} from './dto/correction-notes.response.dto';

/**
 * Correction des notes après publication (N-06) : demande motivée, décision
 * (approbation ou refus motivé), historique par lot.
 *
 * Rôles par défaut (configurables, hypothèse de première version) : demande
 * par `ENSEIGNANT` titulaire ou `CHEF_SECTION` du périmètre ; décision par
 * `DIRECTEUR_GENERAL`. L'historique d'un lot suit le périmètre du dépôt
 * (N-04).
 */
@ApiTags('Pédagogie — Corrections de notes après publication')
@ApiBearerAuth('JWT')
@Roles('ADMIN')
@Controller({ path: 'corrections-notes', version: '1' })
export class CorrectionNotesController {
  constructor(private readonly corrections: CorrectionNotesService) {}

  // ── POST /api/v1/corrections-notes ───────────────────────────────────────

  @Post()
  // Rôles configurables : le garde dédié remplace le `@Roles('ADMIN')` de la classe.
  @Roles()
  @UseGuards(DemandeurCorrectionNotesGuard)
  @ApiOperation({
    summary: 'Demander la correction de notes d’un lot publié (N-06)',
    description:
      'Motif obligatoire ; notes du lot et valeurs rectifiées. Le lot doit être publié. Une note ne ' +
      'figure que dans une demande en attente à la fois. Les comptes habilités à décider sont notifiés.',
  })
  @ApiBody({ type: DemanderCorrectionNotesDto })
  @ApiResponse({ status: 201, type: CorrectionNotesResponseDto })
  @ApiResponse({ status: 400, description: 'Note hors du lot, en double ou valeur inchangée ; motif absent' })
  @ApiResponse({ status: 403, description: 'Rôle non habilité, ou lot hors périmètre (titulaire, section)' })
  @ApiResponse({ status: 404, description: 'Lot introuvable' })
  @ApiResponse({ status: 409, description: 'Lot non publié, ou note déjà visée par une demande en attente' })
  demander(
    @Body() dto: DemanderCorrectionNotesDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<CorrectionNotesResponseDto> {
    return this.corrections.demander(dto, user);
  }

  // ── GET /api/v1/corrections-notes?lotId= ─────────────────────────────────

  @Get()
  @Roles(
    'ADMIN',
    'DGA_ETUDES',
    'DIRECTEUR_GENERAL',
    'SCOLARITE',
    'CHEF_DEPARTEMENT',
    'SECRETAIRE_DEPARTEMENT',
    'CHEF_SECTION',
    'ENSEIGNANT',
  )
  @ApiOperation({
    summary: 'Historique des corrections d’un lot (N-06)',
    description:
      'Même périmètre que le dépôt du lot (N-04). Les plus récentes d’abord. Consultation journalisée.',
  })
  @ApiResponse({ status: 200, type: PaginatedCorrectionsNotesResponseDto })
  @ApiResponse({ status: 404, description: 'Lot introuvable ou hors périmètre' })
  findByLot(
    @Query() query: ListCorrectionsLotQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<PaginatedCorrectionsNotesResponseDto> {
    return this.corrections.findByLot(query, user);
  }

  // ── GET /api/v1/corrections-notes/a-decider ──────────────────────────────
  // Déclarée avant `:id`, sinon « a-decider » serait lu comme un identifiant.

  @Get('a-decider')
  @Roles()
  @UseGuards(DecideurCorrectionNotesGuard)
  @ApiOperation({
    summary: 'Demandes de correction en attente de décision (N-06)',
    description:
      'Hors demandes de l’appelant et lots de ses propres cours (séparation des rôles). Plus anciennes ' +
      'd’abord. Consultation journalisée.',
  })
  @ApiResponse({ status: 200, type: PaginatedCorrectionsNotesResponseDto })
  findADecider(
    @Query() query: PaginationDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<PaginatedCorrectionsNotesResponseDto> {
    return this.corrections.findADecider(query, user);
  }

  // ── GET /api/v1/corrections-notes/:id ────────────────────────────────────

  @Get(':id')
  @Roles()
  @UseGuards(LecteurCorrectionNotesGuard)
  @ApiOperation({ summary: 'Détail d’une demande de correction (N-06)' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: CorrectionNotesResponseDto })
  @ApiResponse({ status: 404, description: 'Demande introuvable ou hors de vos droits' })
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<CorrectionNotesResponseDto> {
    return this.corrections.findOne(id, user);
  }

  // ── POST /api/v1/corrections-notes/:id/decision ──────────────────────────

  @Post(':id/decision')
  @HttpCode(HttpStatus.OK)
  @Roles()
  @UseGuards(DecideurCorrectionNotesGuard)
  @ApiOperation({
    summary: 'Approuver ou refuser une demande de correction (N-06)',
    description:
      'Refus : motif obligatoire, aucune note ne change. Approbation : version rectificative du lot, notes ' +
      'modifiées si elles n’ont pas changé depuis la demande, historique, preuve de communication remise à ' +
      'jour ; demandeur, étudiants concernés et destinataires du dépôt notifiés. Le demandeur et le ' +
      'titulaire du cours ne décident pas. La version lue de la demande est exigée (verrou optimiste).',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: DeciderCorrectionNotesDto })
  @ApiResponse({ status: 200, type: CorrectionNotesResponseDto })
  @ApiResponse({ status: 400, description: 'Motif absent pour un refus' })
  @ApiResponse({ status: 403, description: 'Rôle non habilité, demandeur ou titulaire du cours' })
  @ApiResponse({ status: 404, description: 'Demande introuvable' })
  @ApiResponse({
    status: 409,
    description: 'Déjà décidée, version différente, ou note modifiée depuis la demande',
  })
  decider(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DeciderCorrectionNotesDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<CorrectionNotesResponseDto> {
    return this.corrections.decider(id, dto, user);
  }
}
