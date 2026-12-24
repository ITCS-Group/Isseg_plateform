import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import {
  AbandonnerProjetActeDto,
  CreerModeleActeDto,
  CreerProjetActeDto,
  DeciderProjetActeDto,
  ListModelesActesQueryDto,
  ListProjetsActesQueryDto,
  ModeleActeDto,
  ModifierModeleActeDto,
  PaginatedModelesActesResponseDto,
  PaginatedProjetsActesResponseDto,
  ProjetActeDetailDto,
  ProjetActeDto,
  ReviserProjetActeDto,
  RevisionProjetActeDto,
  SoumettreProjetActeDto,
} from './projets-actes.dto';
import {
  LectureProjetActeGuard,
  RedactionProjetActeGuard,
  SignatureProjetActeGuard,
} from './projets-actes.guards';
import { ProjetsActesService } from './projets-actes.service';

/**
 * Modèles de rédaction des actes (C-03). Rôles configurables
 * (`PROJETS_ACTES_ROLES_*`) : gardes dédiées, `@Roles()` vide.
 */
@ApiTags('Secrétariat central — Projets d’actes')
@ApiBearerAuth('JWT')
@Roles()
@ApiResponse({ status: 403, description: 'Rôle non autorisé' })
@Controller({ path: 'modeles-actes', version: '1' })
export class ModelesActesController {
  constructor(private readonly projets: ProjetsActesService) {}

  @Get()
  @UseGuards(LectureProjetActeGuard)
  @ApiOperation({ summary: 'Modèles de rédaction (filtres rubrique, actif ; paginé)' })
  @ApiResponse({ status: 200, type: PaginatedModelesActesResponseDto })
  lister(@Query() query: ListModelesActesQueryDto): Promise<PaginatedModelesActesResponseDto> {
    return this.projets.listerModeles(query);
  }

  @Post()
  @UseGuards(RedactionProjetActeGuard)
  @ApiOperation({ summary: 'Créer un modèle (code unique, rubrique de la liste configurée)' })
  @ApiBody({ type: CreerModeleActeDto })
  @ApiResponse({ status: 201, type: ModeleActeDto })
  @ApiResponse({ status: 409, description: 'Code déjà utilisé' })
  creer(@Body() dto: CreerModeleActeDto, @CurrentUser() user: AuthenticatedUser): Promise<ModeleActeDto> {
    return this.projets.creerModele(dto, user);
  }

  @Patch(':id')
  @UseGuards(RedactionProjetActeGuard)
  @ApiOperation({ summary: 'Modifier ou désactiver un modèle (jamais supprimé ; code immuable)' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: ModifierModeleActeDto })
  @ApiResponse({ status: 200, type: ModeleActeDto })
  @ApiResponse({ status: 409, description: 'Modifié entre-temps' })
  modifier(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ModifierModeleActeDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<ModeleActeDto> {
    return this.projets.modifierModele(id, dto, user);
  }
}

/**
 * Projets d'actes (C-03) : rédaction par le service, révisions conservées,
 * signature par l'autorité qui numérote l'acte au registre des actes (C-01).
 */
@ApiTags('Secrétariat central — Projets d’actes')
@ApiBearerAuth('JWT')
@Roles()
@ApiResponse({ status: 403, description: 'Rôle non autorisé' })
@Controller({ path: 'projets-actes', version: '1' })
export class ProjetsActesController {
  constructor(private readonly projets: ProjetsActesService) {}

  @Post()
  @UseGuards(RedactionProjetActeGuard)
  @ApiOperation({
    summary: 'Rédiger un projet d’acte, à partir d’un modèle ou librement',
    description: 'Aucun numéro : il est attribué à la signature.',
  })
  @ApiBody({ type: CreerProjetActeDto })
  @ApiResponse({ status: 201, type: ProjetActeDetailDto })
  @ApiResponse({ status: 400, description: 'Rubrique inconnue, texte manquant' })
  @ApiResponse({ status: 422, description: 'Modèle désactivé' })
  creer(
    @Body() dto: CreerProjetActeDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<ProjetActeDetailDto> {
    return this.projets.creer(dto, user);
  }

  @Get()
  @UseGuards(LectureProjetActeGuard)
  @ApiOperation({ summary: 'Projets d’actes (filtres statut, rubrique, recherche ; paginé)' })
  @ApiResponse({ status: 200, type: PaginatedProjetsActesResponseDto })
  lister(@Query() query: ListProjetsActesQueryDto): Promise<PaginatedProjetsActesResponseDto> {
    return this.projets.lister(query);
  }

  @Get(':id')
  @UseGuards(LectureProjetActeGuard)
  @ApiOperation({ summary: 'Détail : texte courant, révisions et historique' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: ProjetActeDetailDto })
  @ApiResponse({ status: 404, description: 'Projet introuvable' })
  detail(@Param('id', ParseUUIDPipe) id: string): Promise<ProjetActeDetailDto> {
    return this.projets.detail(id);
  }

  @Get(':id/revisions/:numero')
  @UseGuards(LectureProjetActeGuard)
  @ApiOperation({ summary: 'Texte complet d’une révision' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiParam({ name: 'numero', type: Number })
  @ApiResponse({ status: 200, type: RevisionProjetActeDto })
  @ApiResponse({ status: 404, description: 'Révision introuvable' })
  revision(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('numero', ParseIntPipe) numero: number,
  ): Promise<RevisionProjetActeDto> {
    return this.projets.revision(id, numero);
  }

  @Patch(':id')
  @UseGuards(RedactionProjetActeGuard)
  @ApiOperation({ summary: 'Réviser le texte (nouvelle révision, la précédente est conservée)' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: ReviserProjetActeDto })
  @ApiResponse({ status: 200, type: ProjetActeDetailDto })
  @ApiResponse({ status: 409, description: 'Projet soumis, signé, abandonné ou modifié entre-temps' })
  reviser(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReviserProjetActeDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<ProjetActeDetailDto> {
    return this.projets.reviser(id, dto, user);
  }

  @Post(':id/soumission')
  @HttpCode(200)
  @UseGuards(RedactionProjetActeGuard)
  @ApiOperation({ summary: 'Soumettre la révision courante à la signature' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: SoumettreProjetActeDto })
  @ApiResponse({ status: 200, type: ProjetActeDto })
  @ApiResponse({ status: 409, description: 'Statut incompatible ou modifié entre-temps' })
  soumettre(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SoumettreProjetActeDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<ProjetActeDto> {
    return this.projets.soumettre(id, dto, user);
  }

  @Post(':id/decision')
  @HttpCode(200)
  @UseGuards(SignatureProjetActeGuard)
  @ApiOperation({
    summary: 'Signer (numérote l’acte au registre des actes) ou renvoyer avec motif',
    description: 'La signature porte sur la révision lue, qui doit être la révision soumise.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: DeciderProjetActeDto })
  @ApiResponse({ status: 200, type: ProjetActeDto })
  @ApiResponse({ status: 403, description: 'Le signataire a rédigé le projet' })
  @ApiResponse({
    status: 409,
    description: 'Projet non soumis, révision dépassée, registre ACTES_DG absent ou modifié entre-temps',
  })
  decider(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DeciderProjetActeDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<ProjetActeDto> {
    return this.projets.decider(id, dto, user);
  }

  @Post(':id/abandon')
  @HttpCode(200)
  @UseGuards(RedactionProjetActeGuard)
  @ApiOperation({ summary: 'Abandonner un projet non signé (motif obligatoire, projet conservé)' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: AbandonnerProjetActeDto })
  @ApiResponse({ status: 200, type: ProjetActeDto })
  @ApiResponse({ status: 409, description: 'Projet signé, déjà abandonné ou modifié entre-temps' })
  abandonner(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AbandonnerProjetActeDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<ProjetActeDto> {
    return this.projets.abandonner(id, dto, user);
  }
}
