import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { ROLE_DECISION_COURS, ROLES_LECTURE_COURS, ROLES_SAISIE_COURS } from './cours-scenarises.roles';
import { CoursScenarisesService } from './cours-scenarises.service';
import {
  CoursDetailResponseDto,
  CreerCoursDto,
  DeciderCoursDto,
  ListCoursQueryDto,
  ModifierCoursDto,
  PaginatedCoursResponseDto,
} from './dto/cours-scenarises.dto';

@ApiTags('Pédagogie — Cours')
@ApiBearerAuth('JWT')
@Roles(...ROLES_LECTURE_COURS)
@Controller({ path: 'cours-scenarises', version: '1' })
export class CoursScenarisesController {
  constructor(private readonly cours: CoursScenarisesService) {}

  @Get()
  @ApiOperation({
    summary: 'Lister les cours (paginés, par code)',
    description:
      'Un ENSEIGNANT voit ses cours ; un CHEF_DEPARTEMENT, ceux des enseignants de son ' +
      'département et ceux donnés aux classes de ses filières.',
  })
  @ApiResponse({ status: 200, type: PaginatedCoursResponseDto })
  lister(@Query() query: ListCoursQueryDto, @CurrentUser() user: AuthenticatedUser): Promise<PaginatedCoursResponseDto> {
    return this.cours.lister(query, user);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Détail d’un cours et de ses décisions' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: CoursDetailResponseDto })
  @ApiResponse({ status: 404, description: 'Cours introuvable ou hors de portée du compte' })
  detail(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<CoursDetailResponseDto> {
    return this.cours.detail(id, user);
  }

  @Post()
  @Roles(...ROLES_SAISIE_COURS)
  @ApiOperation({ summary: 'Créer un cours, en attente de validation par la DGA Études' })
  @ApiResponse({ status: 201, type: CoursDetailResponseDto })
  @ApiResponse({ status: 404, description: 'Enseignant introuvable ou hors du département du chef' })
  @ApiResponse({ status: 409, description: 'Code déjà utilisé' })
  @ApiResponse({ status: 422, description: 'Titulaire non indiqué ou plus en activité' })
  creer(@Body() dto: CreerCoursDto, @CurrentUser() user: AuthenticatedUser): Promise<CoursDetailResponseDto> {
    return this.cours.creer(dto, user);
  }

  @Put(':id')
  @Roles(...ROLES_SAISIE_COURS)
  @ApiOperation({ summary: 'Modifier un cours en attente ou à réviser ; il repart en validation' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: CoursDetailResponseDto })
  @ApiResponse({ status: 403, description: 'Ni titulaire, ni son chef de département, ni DGA Études' })
  @ApiResponse({ status: 409, description: 'Cours approuvé ou rejeté, version dépassée, ou code déjà utilisé' })
  modifier(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ModifierCoursDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<CoursDetailResponseDto> {
    return this.cours.modifier(id, dto, user);
  }

  @Post(':id/decision')
  @HttpCode(200)
  @Roles(ROLE_DECISION_COURS)
  @ApiOperation({ summary: 'Approuver, renvoyer pour révision ou rejeter un cours en attente' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: CoursDetailResponseDto })
  @ApiResponse({ status: 403, description: 'Le compte est titulaire du cours' })
  @ApiResponse({ status: 409, description: 'Cours déjà décidé, ou version dépassée' })
  decider(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DeciderCoursDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<CoursDetailResponseDto> {
    return this.cours.decider(id, dto, user);
  }
}
