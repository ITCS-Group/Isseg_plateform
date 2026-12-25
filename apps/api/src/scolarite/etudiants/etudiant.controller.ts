import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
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
import { PaginationDto } from '../../common/dto/pagination.dto';
import { CreateEtudiantDto } from './dto/create-etudiant.dto';
import { EtudiantResponseDto, PaginatedEtudiantResponseDto } from './dto/etudiant.response.dto';
import { ListEtudiantQueryDto } from './dto/list-etudiant-query.dto';
import { PaginatedMesInscriptionsDto } from './dto/mes-inscriptions.dto';
import { UpdateEtudiantDto } from './dto/update-etudiant.dto';
import { EtudiantService, ROLE_ETUDIANT } from './etudiant.service';

/**
 * Rôles autorisés sur le référentiel étudiant : la Scolarité, service
 * propriétaire, et l'administration. Le `RolesGuard` n'accorde aucun
 * passe-droit implicite à `ADMIN` : il est donc listé explicitement.
 */
export const ROLES_REFERENTIEL_ETUDIANT = ['SCOLARITE', 'ADMIN'] as const;

/**
 * Référentiel étudiant (P0-05).
 *
 * Partage le préfixe `/etudiants` avec `RegularityController`
 * (`GET /etudiants/:matricule/statut-regularite`) sans collision : toutes les
 * routes ci-dessous ont au plus un segment après `/etudiants`, sauf
 * `moi/inscriptions` dont le second segment diffère, et `:id` est contrôlé
 * comme UUID (cf. etudiant-routes.spec.ts).
 */
@ApiTags('Étudiants')
@ApiBearerAuth('JWT')
@Roles(...ROLES_REFERENTIEL_ETUDIANT)
@ApiResponse({ status: 401, description: 'Non authentifié (JWT absent ou invalide)' })
@ApiResponse({ status: 403, description: 'Rôle insuffisant (SCOLARITE ou ADMIN requis)' })
@Controller({ path: 'etudiants', version: '1' })
export class EtudiantController {
  constructor(private readonly etudiantService: EtudiantService) {}

  // ── GET /api/v1/etudiants ────────────────────────────────────────────────

  @Get()
  @ApiOperation({
    summary: 'Lister les étudiants (paginé, recherche sur nom, prénom, matricule ou INE)',
  })
  @ApiResponse({ status: 200, type: PaginatedEtudiantResponseDto })
  @ApiResponse({ status: 400, description: 'Paramètres de requête invalides' })
  findAll(@Query() query: ListEtudiantQueryDto): Promise<PaginatedEtudiantResponseDto> {
    return this.etudiantService.findAll(query);
  }

  // ── GET /api/v1/etudiants/moi/inscriptions ───────────────────────────────

  /** Seule route de ce contrôleur ouverte à l'étudiant, et à lui seul : ses propres années. */
  @Get('moi/inscriptions')
  @Roles(ROLE_ETUDIANT)
  @ApiOperation({
    summary: 'Mes inscriptions, par année universitaire (étudiant connecté, paginé)',
    description:
      'Années les plus récentes d’abord. Donne l’`anneeId` attendu par les demandes de documents, de ' +
      'relevés et les résultats annuels. Liste vide si le compte n’a pas de fiche étudiant.',
  })
  @ApiResponse({ status: 200, type: PaginatedMesInscriptionsDto })
  mesInscriptions(
    @Query() query: PaginationDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<PaginatedMesInscriptionsDto> {
    return this.etudiantService.mesInscriptions(user.id, query);
  }

  // ── GET /api/v1/etudiants/:id ────────────────────────────────────────────

  @Get(':id')
  @ApiOperation({ summary: "Fiche d'un étudiant" })
  @ApiParam({ name: 'id', format: 'uuid', description: "UUID de l'étudiant" })
  @ApiResponse({ status: 200, type: EtudiantResponseDto })
  @ApiResponse({ status: 400, description: 'Identifiant non UUID' })
  @ApiResponse({ status: 404, description: 'Étudiant introuvable' })
  findOne(@Param('id', ParseUUIDPipe) id: string): Promise<EtudiantResponseDto> {
    return this.etudiantService.findOne(id);
  }

  // ── POST /api/v1/etudiants ───────────────────────────────────────────────

  @Post()
  @ApiOperation({
    summary: 'Créer un étudiant et son compte utilisateur (inactif)',
    description:
      "Crée dans une même transaction le compte (rôle ETUDIANT, inactif, mot de passe aléatoire " +
      "jamais communiqué) et la fiche étudiant. Aucun matricule n'est attribué ici : il l'est au " +
      "passage du dossier d'inscription à INSCRIT. L'activation du compte est une étape distincte.",
  })
  @ApiBody({ type: CreateEtudiantDto })
  @ApiResponse({ status: 201, type: EtudiantResponseDto })
  @ApiResponse({ status: 400, description: 'Données invalides (date de naissance, INE vide…)' })
  @ApiResponse({ status: 409, description: 'Adresse e-mail ou INE déjà utilisé' })
  create(
    @Body() dto: CreateEtudiantDto,
    @CurrentUser('id') actorId: string,
  ): Promise<EtudiantResponseDto> {
    return this.etudiantService.create(dto, actorId);
  }

  // ── PATCH /api/v1/etudiants/:id ──────────────────────────────────────────

  @Patch(':id')
  @ApiOperation({
    summary: "Modifier le téléphone ou l'INE d'un étudiant",
    description: "Toute modification de l'INE est journalisée avec l'ancienne et la nouvelle valeur.",
  })
  @ApiParam({ name: 'id', format: 'uuid', description: "UUID de l'étudiant" })
  @ApiBody({ type: UpdateEtudiantDto })
  @ApiResponse({ status: 200, type: EtudiantResponseDto })
  @ApiResponse({ status: 400, description: 'Données invalides ou aucun champ fourni' })
  @ApiResponse({ status: 404, description: 'Étudiant introuvable' })
  @ApiResponse({ status: 409, description: 'INE déjà attribué à un autre étudiant' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateEtudiantDto,
    @CurrentUser('id') actorId: string,
  ): Promise<EtudiantResponseDto> {
    return this.etudiantService.update(id, dto, actorId);
  }
}
