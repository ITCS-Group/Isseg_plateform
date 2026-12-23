import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import {
  DemandeReleveResponseDto,
  DemanderMonReleveDto,
  DemanderReleveDto,
  ListRelevesEtudiantQueryDto,
  PaginatedRelevesNotesResponseDto,
} from './dto/releves-notes.dto';
import { RelevesNotesService, ROLE_DELIVRANCE_RELEVES } from './releves-notes.service';

const REPONSES_REFUS =
  'Résultats incomplets ou non clôturés (période de réclamation, réclamation, correction, rattrapage), ' +
  'étudiant non régulier ou sans matricule, registre RELEVE_NOTES non créé';

/**
 * Relevés de notes annuels (N-08) : documents numérotés (B-06) générés en
 * PDF par le worker. Le PDF se lit par `GET /documents/:id` puis
 * `GET /fichiers/:fichierId/contenu`, selon la règle de lecture du relevé.
 */
@ApiTags('Pédagogie — Relevés de notes (N-08)')
@ApiBearerAuth('JWT')
@Roles(ROLE_DELIVRANCE_RELEVES)
@Controller({ path: 'releves-notes', version: '1' })
export class RelevesNotesController {
  constructor(private readonly service: RelevesNotesService) {}

  @Post('moi')
  @Roles('ETUDIANT')
  @ApiOperation({ summary: 'Demander mon relevé de notes pour une année' })
  @ApiResponse({ status: 201, type: DemandeReleveResponseDto })
  @ApiResponse({ status: 404, description: 'Aucune inscription pour l’année' })
  @ApiResponse({ status: 409, description: REPONSES_REFUS })
  demanderMonReleve(
    @Body() dto: DemanderMonReleveDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<DemandeReleveResponseDto> {
    return this.service.demanderMonReleve(dto.anneeId, user);
  }

  @Get('moi')
  @Roles('ETUDIANT')
  @ApiOperation({ summary: 'Mes relevés de notes (paginés, les plus récents d’abord)' })
  @ApiResponse({ status: 200, type: PaginatedRelevesNotesResponseDto })
  mesReleves(
    @Query() query: PaginationDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<PaginatedRelevesNotesResponseDto> {
    return this.service.mesReleves(query, user);
  }

  @Post()
  @ApiOperation({ summary: 'Délivrer le relevé de notes d’un étudiant pour une année (Scolarité)' })
  @ApiResponse({ status: 201, type: DemandeReleveResponseDto })
  @ApiResponse({ status: 404, description: 'Aucune inscription de l’étudiant pour l’année' })
  @ApiResponse({ status: 409, description: REPONSES_REFUS })
  demander(
    @Body() dto: DemanderReleveDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<DemandeReleveResponseDto> {
    return this.service.demanderPourEtudiant(dto.etudiantId, dto.anneeId, user);
  }

  @Get()
  @ApiOperation({ summary: 'Relevés de notes d’un étudiant (paginés, Scolarité)' })
  @ApiResponse({ status: 200, type: PaginatedRelevesNotesResponseDto })
  @ApiResponse({ status: 404, description: 'Étudiant introuvable' })
  relevesEtudiant(
    @Query() query: ListRelevesEtudiantQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<PaginatedRelevesNotesResponseDto> {
    return this.service.relevesEtudiant(query, user);
  }
}
