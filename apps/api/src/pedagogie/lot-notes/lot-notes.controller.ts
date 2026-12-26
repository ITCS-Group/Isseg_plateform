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
import { PaginationDto } from '../../common/dto/pagination.dto';
import { DecideurCircuitNotesGuard } from './decideur-circuit-notes.guard';
import { LotNotesService } from './lot-notes.service';
import { PublicationNotesService } from './publication-notes.service';
import { TransitionsLotNotesService } from './transitions-lot-notes.service';
import { CreateLotNotesDto } from './dto/create-lot-notes.dto';
import { DeciderLotNotesDto } from './dto/decider-lot-notes.dto';
import { ListDepotsQueryDto } from './dto/list-depots-query.dto';
import { ListLotNotesQueryDto } from './dto/list-lot-notes-query.dto';
import {
  LotNotesDetailResponseDto,
  LotNotesResponseDto,
  PaginatedLotNotesResponseDto,
} from './dto/lot-notes.response.dto';
import { DepotLotNotesResponseDto } from './dto/publication-notes.response.dto';

/** Rôles qui ouvrent un dépôt, et donc la liste des dépôts (N-04). */
const ROLES_DEPOT = [
  'ADMIN',
  'DGA_ETUDES',
  'DIRECTEUR_GENERAL',
  'SCOLARITE',
  'CHEF_DEPARTEMENT',
  'SECRETAIRE_DEPARTEMENT',
  'CHEF_SECTION',
  'ENSEIGNANT',
];

/**
 * Lots de notes du circuit de validation : création et lecture (N-01),
 * décisions et lots à décider (N-03), publication et dépôt (N-04).
 *
 * Lecture ouverte aux rôles qui interviennent dans le circuit par défaut :
 * ENSEIGNANT (ses lots seulement), CHEF_SECTION et CHEF_DEPARTEMENT (lots des
 * filières de leur périmètre, B-03), DGA_ETUDES, DIRECTEUR_GENERAL, ADMIN. Les
 * décisions sont ouvertes aux rôles configurés par étape
 * (`circuit-notes.config.ts`, hypothèse D-02) : un rôle ajouté par
 * configuration décide et voit ses lots à décider, mais n'obtient pas la
 * lecture générale ci-dessus sans modification du code.
 */
@ApiTags('Pédagogie — Lots de notes (circuit de validation)')
@ApiBearerAuth('JWT')
@Roles('ADMIN')
@Controller({ path: 'lots-notes', version: '1' })
export class LotNotesController {
  constructor(
    private readonly lotNotesService: LotNotesService,
    private readonly transitions: TransitionsLotNotesService,
    private readonly publication: PublicationNotesService,
  ) {}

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
  @Roles('ADMIN', 'DGA_ETUDES', 'CHEF_DEPARTEMENT', 'CHEF_SECTION', 'DIRECTEUR_GENERAL', 'ENSEIGNANT')
  @ApiOperation({
    summary: 'Lister les lots de notes, filtrables par étape, cours-classe, département, année, session',
    description:
      'Un appelant ENSEIGNANT ne voit que les lots de ses propres cours ; un CHEF_DEPARTEMENT ou ' +
      'un CHEF_SECTION, que ceux des filières de son périmètre (B-03).',
  })
  @ApiResponse({ status: 200, type: PaginatedLotNotesResponseDto })
  findAll(
    @Query() query: ListLotNotesQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<PaginatedLotNotesResponseDto> {
    return this.lotNotesService.findAll(query, user);
  }

  // ── GET /api/v1/lots-notes/a-decider ─────────────────────────────────────
  // Déclarée avant `:id`, sinon « a-decider » serait lu comme un identifiant.

  @Get('a-decider')
  // Aucun rôle statique (les rôles décideurs sont configurables) : le garde
  // dédié remplace le `@Roles('ADMIN')` de la classe.
  @Roles()
  @UseGuards(DecideurCircuitNotesGuard)
  @ApiOperation({
    summary: 'Lister les lots sur lesquels l’appelant peut décider maintenant (N-03)',
    description:
      'Lots à une étape où l’un des rôles de l’appelant est habilité et couvre le lot (titulaire ' +
      'du cours à la saisie, périmètre pour un chef de section ou de département). Les lots de ses ' +
      'propres cours n’y figurent qu’à la saisie (séparation des rôles). Plus anciens d’abord.',
  })
  @ApiResponse({ status: 200, type: PaginatedLotNotesResponseDto })
  @ApiResponse({ status: 403, description: 'Aucun rôle décideur du circuit' })
  findADecider(
    @Query() query: PaginationDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<PaginatedLotNotesResponseDto> {
    return this.lotNotesService.findADecider(query, user);
  }

  // ── GET /api/v1/lots-notes/depots ────────────────────────────────────────
  // Déclarée avant `:id`, comme « a-decider ».

  @Get('depots')
  @Roles(...ROLES_DEPOT)
  @ApiOperation({
    summary: 'Lister les lots publiés dont l’appelant peut consulter le dépôt (N-04)',
    description:
      'Mêmes rôles et même périmètre que `GET /lots-notes/:id/depot`. Derniers publiés d’abord. ' +
      'Aucune note ni aucun étudiant dans la réponse.',
  })
  @ApiResponse({ status: 200, type: PaginatedLotNotesResponseDto })
  depots(
    @Query() query: ListDepotsQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<PaginatedLotNotesResponseDto> {
    return this.publication.depots(query, user);
  }

  // ── GET /api/v1/lots-notes/:id ───────────────────────────────────────────

  @Get(':id')
  @Roles('ADMIN', 'DGA_ETUDES', 'CHEF_DEPARTEMENT', 'CHEF_SECTION', 'DIRECTEUR_GENERAL', 'ENSEIGNANT')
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

  // ── GET /api/v1/lots-notes/:id/depot ─────────────────────────────────────

  @Get(':id/depot')
  @Roles(...ROLES_DEPOT)
  @ApiOperation({
    summary: 'Consulter le dépôt d’un lot publié : étudiants, notes et preuve de communication (N-04)',
    description:
      'Dépôt unique et électronique destiné au département, à la Scolarité et à la DGA Études. ' +
      'SCOLARITE, DGA_ETUDES, DIRECTEUR_GENERAL et ADMIN voient tout lot publié ; CHEF_DEPARTEMENT, ' +
      'SECRETAIRE_DEPARTEMENT et CHEF_SECTION ceux de leur périmètre (B-03) ; ENSEIGNANT ceux de ses ' +
      'cours. Étudiants paginés, par nom. Consultation journalisée.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: DepotLotNotesResponseDto })
  @ApiResponse({ status: 404, description: 'Lot introuvable ou hors périmètre' })
  @ApiResponse({ status: 409, description: 'Lot non publié' })
  depot(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: PaginationDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<DepotLotNotesResponseDto> {
    return this.publication.depot(id, query, user);
  }

  // ── POST /api/v1/lots-notes/:id/decisions ────────────────────────────────

  @Post(':id/decisions')
  @HttpCode(HttpStatus.OK)
  @Roles()
  @UseGuards(DecideurCircuitNotesGuard)
  @ApiOperation({
    summary: 'Décider sur un lot à son étape courante : approuver, rejeter ou renvoyer (N-03)',
    description:
      'APPROUVE fait passer à l’étape suivante (à la saisie enseignant : soumission, refusée pour un ' +
      'lot sans note) ; REJETE renvoie à la saisie enseignant ; RENVOYE à l’étape précédente. Motif ' +
      'obligatoire pour un rejet ou un renvoi. La version lue du lot est exigée (verrou optimiste). ' +
      'Au Grand Conseil, APPROUVE publie le lot (N-04) : notes mises à disposition des étudiants, ' +
      'qui sont notifiés, et dépôt adressé au département, à la Scolarité et à la DGA Études. Aux ' +
      'autres étapes, les comptes habilités à l’étape résultante sont notifiés.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: DeciderLotNotesDto })
  @ApiResponse({ status: 200, type: LotNotesDetailResponseDto })
  @ApiResponse({ status: 400, description: 'Motif absent pour un rejet ou un renvoi' })
  @ApiResponse({
    status: 403,
    description:
      'Rôle non habilité à l’étape courante, lot hors périmètre, ou titulaire du cours après la saisie',
  })
  @ApiResponse({ status: 404, description: 'Lot introuvable' })
  @ApiResponse({
    status: 409,
    description:
      'Décision non recevable à cette étape, lot modifié entre-temps (version), ou soumission d’un lot vide',
  })
  decider(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DeciderLotNotesDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<LotNotesDetailResponseDto> {
    return this.transitions.decider(id, dto, user);
  }
}
