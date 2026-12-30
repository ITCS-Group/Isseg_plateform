import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Put, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { AuthenticatedUser } from '../auth/interfaces/auth.interfaces';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { PaginationDto } from '../common/dto/pagination.dto';
import {
  ListComptesDisponiblesQueryDto,
  PaginatedComptesDisponiblesResponseDto,
  PaginatedDepartementsPersonnelResponseDto,
} from './dto/choix-personnel.dto';
import { CreatePersonnelDto } from './dto/create-personnel.dto';
import { FicheEnseignantDto } from './dto/fiche-enseignant.dto';
import { FicheTechnicienDto } from './dto/fiche-technicien.dto';
import { ListPersonnelQueryDto } from './dto/list-personnel-query.dto';
import {
  PaginatedPersonnelResponseDto,
  PersonnelResponseDto,
} from './dto/personnel.response.dto';
import { UpdatePersonnelDto } from './dto/update-personnel.dto';
import { ROLES_ECRITURE_PERSONNEL, ROLES_LECTURE_PERSONNEL } from './personnel.roles';
import { PersonnelService } from './personnel.service';

/**
 * Référentiel du personnel (chantier B-02).
 *
 * Les rôles de lecture sont posés sur la classe ; les écritures les
 * remplacent route par route (le `RolesGuard` retient le `@Roles()` le plus
 * proche). Aucune réponse ne contient le salaire.
 */
@ApiTags('Référentiel du personnel')
@ApiBearerAuth('JWT')
@Roles(...ROLES_LECTURE_PERSONNEL)
@Controller({ path: 'personnels', version: '1' })
export class PersonnelController {
  constructor(private readonly personnelService: PersonnelService) {}

  // ── GET /api/v1/personnels ───────────────────────────────────────────────

  @Get()
  @ApiOperation({
    summary: 'Lister le personnel (paginé, trié par nom puis prénom)',
    description:
      `Rôles : ${ROLES_LECTURE_PERSONNEL.join(', ')}. Recherche \`q\` sur le nom, le prénom, ` +
      'le matricule ou le poste ; filtres département, statut d\'emploi, `actif` et `enseignant`. ' +
      'Un CHEF_DEPARTEMENT ne voit que le personnel de son département (périmètre B-03).',
  })
  @ApiResponse({ status: 200, type: PaginatedPersonnelResponseDto })
  @ApiResponse({ status: 403, description: 'Rôle non autorisé' })
  findAll(
    @Query() query: ListPersonnelQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<PaginatedPersonnelResponseDto> {
    return this.personnelService.findAll(query, user);
  }

  // ── GET /api/v1/personnels/comptes-disponibles, /departements ────────────
  // Déclarées avant `:id`, qui les intercepterait.

  @Get('comptes-disponibles')
  @Roles(...ROLES_ECRITURE_PERSONNEL)
  @ApiOperation({
    summary: 'Comptes qui peuvent recevoir une fiche du personnel (paginé)',
    description:
      'Comptes actifs sans fiche du personnel, hors comptes d’étudiants. `RH` n’a pas accès ' +
      'à `GET /utilisateurs` : seuls le nom, le prénom et l’adresse e-mail sont renvoyés.',
  })
  @ApiResponse({ status: 200, type: PaginatedComptesDisponiblesResponseDto })
  @ApiResponse({ status: 403, description: `Rôle requis : ${ROLES_ECRITURE_PERSONNEL.join(' ou ')}` })
  comptesDisponibles(
    @Query() query: ListComptesDisponiblesQueryDto,
  ): Promise<PaginatedComptesDisponiblesResponseDto> {
    return this.personnelService.comptesDisponibles(query);
  }

  @Get('departements')
  @Roles(...ROLES_ECRITURE_PERSONNEL)
  @ApiOperation({ summary: 'Départements de rattachement possibles : identifiant et nom (paginé)' })
  @ApiResponse({ status: 200, type: PaginatedDepartementsPersonnelResponseDto })
  @ApiResponse({ status: 403, description: `Rôle requis : ${ROLES_ECRITURE_PERSONNEL.join(' ou ')}` })
  departements(@Query() query: PaginationDto): Promise<PaginatedDepartementsPersonnelResponseDto> {
    return this.personnelService.departements(query);
  }

  // ── GET /api/v1/personnels/:id ───────────────────────────────────────────

  @Get(':id')
  @ApiOperation({
    summary: 'Récupérer une fiche du personnel par UUID',
    description: `Rôles : ${ROLES_LECTURE_PERSONNEL.join(', ')}.`,
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: PersonnelResponseDto })
  @ApiResponse({ status: 403, description: 'Rôle non autorisé' })
  @ApiResponse({ status: 404, description: 'Fiche introuvable ou hors périmètre' })
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<PersonnelResponseDto> {
    return this.personnelService.findOne(id, user);
  }

  // ── POST /api/v1/personnels ──────────────────────────────────────────────

  @Post()
  @Roles(...ROLES_ECRITURE_PERSONNEL)
  @ApiOperation({
    summary: 'Créer une fiche du personnel rattachée à un compte existant',
    description: 'La fiche est créée active. Le salaire n\'est pas géré par cette route.',
  })
  @ApiBody({ type: CreatePersonnelDto })
  @ApiResponse({ status: 201, type: PersonnelResponseDto })
  @ApiResponse({ status: 403, description: `Rôle requis : ${ROLES_ECRITURE_PERSONNEL.join(' ou ')}` })
  @ApiResponse({ status: 404, description: 'Compte utilisateur ou département introuvable' })
  @ApiResponse({
    status: 409,
    description: 'Le compte a déjà une fiche du personnel, ou le matricule est déjà utilisé',
  })
  create(
    @Body() dto: CreatePersonnelDto,
    @CurrentUser('id') actorId: string,
  ): Promise<PersonnelResponseDto> {
    return this.personnelService.create(dto, actorId);
  }

  // ── PATCH /api/v1/personnels/:id ─────────────────────────────────────────

  @Patch(':id')
  @Roles(...ROLES_ECRITURE_PERSONNEL)
  @ApiOperation({
    summary: 'Modifier, désactiver ou réactiver une fiche du personnel',
    description:
      'Il n\'existe pas de suppression : un départ se traduit par `actif: false`, pour ne ' +
      'jamais casser les cours, notes et requêtes rattachés.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: UpdatePersonnelDto })
  @ApiResponse({ status: 200, type: PersonnelResponseDto })
  @ApiResponse({ status: 403, description: `Rôle requis : ${ROLES_ECRITURE_PERSONNEL.join(' ou ')}` })
  @ApiResponse({ status: 404, description: 'Fiche ou département introuvable' })
  @ApiResponse({ status: 409, description: 'Matricule déjà utilisé' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdatePersonnelDto,
    @CurrentUser('id') actorId: string,
  ): Promise<PersonnelResponseDto> {
    return this.personnelService.update(id, dto, actorId);
  }

  // ── PUT /api/v1/personnels/:id/enseignant ────────────────────────────────

  @Put(':id/enseignant')
  @Roles(...ROLES_ECRITURE_PERSONNEL)
  @ApiOperation({
    summary: 'Créer ou remplacer la fiche d’enseignant d’une personne',
    description:
      'Permet de la choisir comme titulaire d’un cours. N’attribue pas le rôle `ENSEIGNANT` ' +
      'à son compte, qui relève de l’administration. Il n’existe pas de suppression.',
  })
  @ApiParam({ name: 'id', format: 'uuid', description: 'UUID de la fiche du personnel' })
  @ApiBody({ type: FicheEnseignantDto })
  @ApiResponse({ status: 200, type: PersonnelResponseDto })
  @ApiResponse({ status: 403, description: `Rôle requis : ${ROLES_ECRITURE_PERSONNEL.join(' ou ')}` })
  @ApiResponse({ status: 404, description: 'Fiche du personnel introuvable' })
  @ApiResponse({ status: 409, description: 'Fiche du personnel désactivée' })
  definirEnseignant(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: FicheEnseignantDto,
    @CurrentUser('id') actorId: string,
  ): Promise<PersonnelResponseDto> {
    return this.personnelService.definirEnseignant(id, dto, actorId);
  }

  // ── PUT /api/v1/personnels/:id/technicien ────────────────────────────────

  @Put(':id/technicien')
  @Roles(...ROLES_ECRITURE_PERSONNEL)
  @ApiOperation({
    summary: 'Rattacher une personne à un sous-service informatique, ou l’en changer',
    description:
      'Sans ce rattachement, un compte `TECHNICIEN` ne voit aucune requête et ne peut pas ' +
      'intervenir. N’attribue pas le rôle à son compte, qui relève de l’administration. ' +
      'Il n’existe pas de suppression.',
  })
  @ApiParam({ name: 'id', format: 'uuid', description: 'UUID de la fiche du personnel' })
  @ApiBody({ type: FicheTechnicienDto })
  @ApiResponse({ status: 200, type: PersonnelResponseDto })
  @ApiResponse({ status: 403, description: `Rôle requis : ${ROLES_ECRITURE_PERSONNEL.join(' ou ')}` })
  @ApiResponse({ status: 404, description: 'Fiche du personnel introuvable' })
  @ApiResponse({ status: 409, description: 'Fiche du personnel désactivée' })
  definirTechnicien(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: FicheTechnicienDto,
    @CurrentUser('id') actorId: string,
  ): Promise<PersonnelResponseDto> {
    return this.personnelService.definirTechnicien(id, dto, actorId);
  }
}
