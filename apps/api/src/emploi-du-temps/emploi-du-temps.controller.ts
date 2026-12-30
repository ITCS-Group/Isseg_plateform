import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../auth/interfaces/auth.interfaces';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { CreneauxService } from './creneaux.service';
import {
  AnnulerSeanceDto,
  CoursDeClasseQueryDto,
  CreerCreneauDto,
  CreerSemestreDto,
  CreneauDto,
  DatesSemestreDto,
  DeplacerSeanceDto,
  ListClassesQueryDto,
  ListCreneauxQueryDto,
  ListSemestresQueryDto,
  ModifierCreneauDto,
  PaginatedClassesDto,
  PaginatedCoursPlacablesDto,
  PaginatedCreneauxDto,
  PaginatedSemestresDto,
  PeriodeQueryDto,
  SeanceDto,
  SeancesQueryDto,
  SemestreDto,
} from './dto/emploi-du-temps.dto';
import { LectureEmploiDuTempsGuard, SaisieEmploiDuTempsGuard, SemestresGuard } from './emploi-du-temps.guards';
import { dateExiste } from './horaires';
import { SeancesService } from './seances.service';
import { SemestresService } from './semestres.service';

@ApiTags('Emplois du temps')
@ApiBearerAuth('JWT')
@Controller({ path: 'emplois-du-temps', version: '1' })
export class EmploiDuTempsController {
  constructor(
    private readonly semestres: SemestresService,
    private readonly creneaux: CreneauxService,
    private readonly lecture: SeancesService,
  ) {}

  // ── Semestres ─────────────────────────────────────────────────────────────

  @Get('semestres')
  @ApiOperation({ summary: 'Semestres et leurs dates (tout compte connecté)' })
  @ApiResponse({ status: 200, type: PaginatedSemestresDto })
  listerSemestres(@Query() query: ListSemestresQueryDto): Promise<PaginatedSemestresDto> {
    return this.semestres.lister(query);
  }

  @Post('semestres')
  @UseGuards(SemestresGuard)
  @ApiOperation({ summary: 'Créer un semestre dans une année universitaire' })
  @ApiResponse({ status: 201, type: SemestreDto })
  @ApiResponse({ status: 409, description: 'Semestre déjà créé, ou dates qui en chevauchent un autre' })
  @ApiResponse({ status: 422, description: 'Dates hors de l’année universitaire' })
  creerSemestre(@Body() dto: CreerSemestreDto, @CurrentUser('id') actorId: string): Promise<SemestreDto> {
    return this.semestres.creer(dto, actorId);
  }

  @Put('semestres/:id')
  @UseGuards(SemestresGuard)
  @ApiOperation({ summary: 'Changer les dates d’un semestre' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: SemestreDto })
  @ApiResponse({ status: 409, description: 'Chevauchement, ou séance déplacée qui sortirait du semestre' })
  modifierSemestre(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DatesSemestreDto,
    @CurrentUser('id') actorId: string,
  ): Promise<SemestreDto> {
    return this.semestres.modifier(id, dto, actorId);
  }

  // ── Séances ───────────────────────────────────────────────────────────────

  @Get('mes-seances')
  @ApiOperation({
    summary: 'Mes séances : mes cours (enseignant), ceux de ma classe (étudiant)',
    description: 'Non paginé : la période est limitée à six semaines.',
  })
  @ApiResponse({ status: 200, type: [SeanceDto] })
  mesSeances(@Query() query: PeriodeQueryDto, @CurrentUser() user: AuthenticatedUser): Promise<SeanceDto[]> {
    return this.lecture.mesSeances(query, user);
  }

  @Get('seances')
  @UseGuards(LectureEmploiDuTempsGuard)
  @ApiOperation({
    summary: 'Séances d’une classe, d’un enseignant ou d’une salle, entre deux dates',
    description: 'Au moins un des trois filtres. Non paginé : la période est limitée à six semaines.',
  })
  @ApiResponse({ status: 200, type: [SeanceDto] })
  seances(@Query() query: SeancesQueryDto, @CurrentUser() user: AuthenticatedUser): Promise<SeanceDto[]> {
    return this.lecture.seances(query, user);
  }

  // ── Semaine type ──────────────────────────────────────────────────────────

  @Get('classes')
  @UseGuards(LectureEmploiDuTempsGuard)
  @ApiOperation({ summary: 'Classes dont l’appelant peut lire l’emploi du temps' })
  @ApiResponse({ status: 200, type: PaginatedClassesDto })
  classes(@Query() query: ListClassesQueryDto, @CurrentUser() user: AuthenticatedUser): Promise<PaginatedClassesDto> {
    return this.lecture.classes(query, user);
  }

  @Get('cours')
  @UseGuards(LectureEmploiDuTempsGuard)
  @ApiOperation({ summary: 'Cours d’une classe, à placer dans son emploi du temps' })
  @ApiResponse({ status: 200, type: PaginatedCoursPlacablesDto })
  cours(
    @Query() query: CoursDeClasseQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<PaginatedCoursPlacablesDto> {
    return this.lecture.coursDeClasse(query, user);
  }

  @Get('creneaux')
  @UseGuards(LectureEmploiDuTempsGuard)
  @ApiOperation({ summary: 'Semaine type d’un semestre' })
  @ApiResponse({ status: 200, type: PaginatedCreneauxDto })
  listerCreneaux(
    @Query() query: ListCreneauxQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<PaginatedCreneauxDto> {
    return this.lecture.creneaux(query, user);
  }

  @Post('creneaux')
  @UseGuards(SaisieEmploiDuTempsGuard)
  @ApiOperation({ summary: 'Placer un cours dans la semaine type' })
  @ApiResponse({ status: 201, type: CreneauDto })
  @ApiResponse({ status: 409, description: 'Salle, enseignant ou classe déjà pris ; salle inutilisable' })
  creerCreneau(@Body() dto: CreerCreneauDto, @CurrentUser() user: AuthenticatedUser): Promise<CreneauDto> {
    return this.creneaux.creer(dto, user);
  }

  @Put('creneaux/:id')
  @UseGuards(SaisieEmploiDuTempsGuard)
  @ApiOperation({ summary: 'Changer le jour, les heures ou la salle, pour tout le semestre' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: CreneauDto })
  @ApiResponse({ status: 409, description: 'Conflit, version dépassée, ou jour figé par des séances déplacées' })
  modifierCreneau(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ModifierCreneauDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<CreneauDto> {
    return this.creneaux.modifier(id, dto, user);
  }

  @Delete('creneaux/:id')
  @HttpCode(204)
  @UseGuards(SaisieEmploiDuTempsGuard)
  @ApiOperation({ summary: 'Retirer un créneau de tout le semestre' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 204 })
  supprimerCreneau(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<void> {
    return this.creneaux.supprimer(id, user);
  }

  // ── Une séance précise ────────────────────────────────────────────────────

  @Post('creneaux/:id/annulations')
  @HttpCode(204)
  @UseGuards(SaisieEmploiDuTempsGuard)
  @ApiOperation({ summary: 'Annuler une séance (enseignant et étudiants prévenus)' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 204 })
  @ApiResponse({ status: 409, description: 'Séance déjà annulée ou déplacée' })
  @ApiResponse({ status: 422, description: 'Aucune séance à cette date' })
  annuler(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AnnulerSeanceDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<void> {
    return this.creneaux.annuler(id, dto, user);
  }

  @Post('creneaux/:id/deplacements')
  @HttpCode(204)
  @UseGuards(SaisieEmploiDuTempsGuard)
  @ApiOperation({ summary: 'Déplacer une séance dans le même semestre (enseignant et étudiants prévenus)' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 204 })
  @ApiResponse({ status: 409, description: 'Séance déjà annulée ou déplacée, ou nouvelle place déjà prise' })
  @ApiResponse({ status: 422, description: 'Aucune séance à cette date, ou nouvelle date hors du semestre' })
  deplacer(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DeplacerSeanceDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<void> {
    return this.creneaux.deplacer(id, dto, user);
  }

  @Delete('creneaux/:id/exceptions/:date')
  @HttpCode(204)
  @UseGuards(SaisieEmploiDuTempsGuard)
  @ApiOperation({ summary: 'Rétablir une séance annulée ou déplacée' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiParam({ name: 'date', example: '2026-11-02', description: 'Date prévue de la séance' })
  @ApiResponse({ status: 204 })
  @ApiResponse({ status: 404, description: 'Séance ni annulée ni déplacée' })
  @ApiResponse({ status: 409, description: 'La place d’origine a été prise' })
  retablir(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('date') date: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<void> {
    if (!dateExiste(date)) throw new BadRequestException('date : date attendue au format AAAA-MM-JJ');
    return this.creneaux.retablir(id, date, user);
  }
}
