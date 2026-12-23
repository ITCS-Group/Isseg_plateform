import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { PaginationDto } from '../../common/dto/pagination.dto';
import {
  CreerReclamationNotesDto,
  DeciderReclamationNotesDto,
  ListReclamationsNotesQueryDto,
} from './dto/reclamations-notes.dto';
import {
  EtatReclamationsLotResponseDto,
  PaginatedReclamationsNotesResponseDto,
  ReclamationNotesDetailResponseDto,
} from './dto/reclamations-notes.response.dto';
import { InstructionReclamationsGuard, RolesReclamationsEnPlus } from './instruction-reclamations.guard';
import { ReclamationsNotesService } from './reclamations-notes.service';

/**
 * Réclamations sur les notes publiées (N-05) : dépôt et suivi par l'étudiant,
 * instruction et décision par la section, supervision par la DGA Études,
 * état de la période et clôture des résultats d'un lot.
 *
 * Chaque route déclare ses propres rôles (aucun rôle par défaut au niveau de
 * la classe). ADMIN n'y figure pas : les réclamations contiennent des motifs
 * et des notes nominatifs (moindre privilège, REGLES § 5 règle 2).
 */
@ApiTags('Pédagogie — Réclamations sur les notes publiées')
@ApiBearerAuth('JWT')
@Controller({ path: 'reclamations-notes', version: '1' })
export class ReclamationsNotesController {
  constructor(private readonly reclamations: ReclamationsNotesService) {}

  // ── POST /api/v1/reclamations-notes ──────────────────────────────────────

  @Post()
  @Roles('ETUDIANT')
  @ApiOperation({
    summary: 'Déposer une réclamation sur un lot publié (N-05)',
    description:
      'Pendant la période de réclamation (publication + NOTES_RECLAMATION_DUREE_JOURS), sur un lot ' +
      'communiqué à l’étudiant, éventuellement sur l’une de ses notes. Une seule réclamation non ' +
      'instruite à la fois par lot. La section est notifiée.',
  })
  @ApiBody({ type: CreerReclamationNotesDto })
  @ApiResponse({ status: 201, type: ReclamationNotesDetailResponseDto })
  @ApiResponse({ status: 403, description: 'Compte sans fiche étudiant' })
  @ApiResponse({ status: 404, description: 'Lot non communiqué à l’étudiant, ou note hors de ses notes du lot' })
  @ApiResponse({ status: 409, description: 'Période close, lot non publié, ou réclamation déjà en cours' })
  deposer(
    @Body() dto: CreerReclamationNotesDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<ReclamationNotesDetailResponseDto> {
    return this.reclamations.deposer(dto, user);
  }

  // ── GET /api/v1/reclamations-notes/miennes ───────────────────────────────

  @Get('miennes')
  @Roles('ETUDIANT')
  @ApiOperation({ summary: 'Lister ses réclamations, les plus récentes d’abord (N-05)' })
  @ApiResponse({ status: 200, type: PaginatedReclamationsNotesResponseDto })
  mesReclamations(
    @Query() query: PaginationDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<PaginatedReclamationsNotesResponseDto> {
    return this.reclamations.mesReclamations(query, user);
  }

  // ── GET /api/v1/reclamations-notes ───────────────────────────────────────

  @Get()
  // Rôles d'instruction configurables : le garde dédié remplace @Roles.
  @Roles()
  @RolesReclamationsEnPlus('DGA_ETUDES')
  @UseGuards(InstructionReclamationsGuard)
  @ApiOperation({
    summary: 'Lister les réclamations à instruire ou instruites (section, DGA Études) (N-05)',
    description:
      'La section voit les réclamations des lots de son périmètre (hors ses propres cours) ; la DGA ' +
      'Études voit toutes les réclamations, sans décider. Filtre statut=DEPOSEE : à instruire. Plus ' +
      'anciennes d’abord. Consultation journalisée.',
  })
  @ApiResponse({ status: 200, type: PaginatedReclamationsNotesResponseDto })
  lister(
    @Query() query: ListReclamationsNotesQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<PaginatedReclamationsNotesResponseDto> {
    return this.reclamations.lister(query, user);
  }

  // ── GET /api/v1/reclamations-notes/lots/:lotId/etat ──────────────────────

  @Get('lots/:lotId/etat')
  @Roles(
    'DGA_ETUDES',
    'DIRECTEUR_GENERAL',
    'SCOLARITE',
    'CHEF_DEPARTEMENT',
    'SECRETAIRE_DEPARTEMENT',
    'CHEF_SECTION',
    'ENSEIGNANT',
    'ETUDIANT',
  )
  @ApiOperation({
    summary: 'État de la période de réclamation et clôture des résultats d’un lot publié (N-05)',
    description:
      'Échéance, période ouverte ou non, résultats clôturés ou non (période terminée, aucune ' +
      'réclamation à instruire ni fondée en attente de correction), compteurs par statut (pas pour ' +
      'un étudiant). DGA Études, DG et Scolarité : tout lot ; département et section : leur ' +
      'périmètre ; enseignant : ses cours ; étudiant : les lots qui lui ont été communiqués.',
  })
  @ApiParam({ name: 'lotId', format: 'uuid' })
  @ApiResponse({ status: 200, type: EtatReclamationsLotResponseDto })
  @ApiResponse({ status: 404, description: 'Lot introuvable ou hors périmètre' })
  @ApiResponse({ status: 409, description: 'Lot non publié' })
  etatLot(
    @Param('lotId', ParseUUIDPipe) lotId: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<EtatReclamationsLotResponseDto> {
    return this.reclamations.etatLot(lotId, user);
  }

  // ── GET /api/v1/reclamations-notes/:id ───────────────────────────────────

  @Get(':id')
  @Roles()
  @RolesReclamationsEnPlus('DGA_ETUDES', 'ETUDIANT')
  @UseGuards(InstructionReclamationsGuard)
  @ApiOperation({
    summary: 'Consulter une réclamation et son historique (N-05)',
    description: 'Étudiant auteur, section habilitée sur le lot, DGA Études. Consultation journalisée.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: ReclamationNotesDetailResponseDto })
  @ApiResponse({ status: 404, description: 'Réclamation introuvable ou inaccessible' })
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<ReclamationNotesDetailResponseDto> {
    return this.reclamations.findOne(id, user);
  }

  // ── POST /api/v1/reclamations-notes/:id/decision ─────────────────────────

  @Post(':id/decision')
  @HttpCode(HttpStatus.OK)
  @Roles()
  @UseGuards(InstructionReclamationsGuard)
  @ApiOperation({
    summary: 'Décider sur une réclamation : fondée ou non fondée, motif obligatoire (N-05)',
    description:
      'Par la section habilitée sur le lot (rôles de l’étape SECTION du circuit, périmètre B-03, ' +
      'jamais le titulaire du cours). Aucune note n’est modifiée : une réclamation fondée attend une ' +
      'correction formelle (N-06). L’étudiant est notifié.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: DeciderReclamationNotesDto })
  @ApiResponse({ status: 200, type: ReclamationNotesDetailResponseDto })
  @ApiResponse({ status: 403, description: 'Non habilité sur ce lot (périmètre, titulaire du cours)' })
  @ApiResponse({ status: 404, description: 'Réclamation introuvable' })
  @ApiResponse({ status: 409, description: 'Déjà décidée, ou modifiée entre-temps (version)' })
  decider(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DeciderReclamationNotesDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<ReclamationNotesDetailResponseDto> {
    return this.reclamations.decider(id, dto, user);
  }
}
