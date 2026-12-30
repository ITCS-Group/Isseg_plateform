import {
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
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { PaginationDto } from '../common/dto/pagination.dto';
import { CertificatsService } from './certificats.service';
import { GestionCertificationsGuard, LectureCertificationsGuard } from './certifications.guards';
import {
  AjouterJourneesDto,
  CertificatsDemandesDto,
  CreerParticipantDto,
  CreerSessionDto,
  ListParticipantsQueryDto,
  ListSessionsQueryDto,
  ModifierParticipantDto,
  ModifierSessionDto,
  PaginatedParticipantsDto,
  PaginatedPresencesDto,
  PaginatedSessionsDto,
  ParticipantDto,
  PrononcerResultatDto,
  RelevePresencesDto,
  SessionDetailDto,
  VersionDto,
} from './dto/certifications.dto';
import { ParticipantsService } from './participants.service';
import { SessionsService } from './sessions.service';

@ApiTags('Certifications (Centre d’innovation pédagogique)')
@ApiBearerAuth('JWT')
@Controller({ path: 'certifications', version: '1' })
export class CertificationsController {
  constructor(
    private readonly sessions: SessionsService,
    private readonly participants: ParticipantsService,
    private readonly certificats: CertificatsService,
  ) {}

  // ── Sessions ──────────────────────────────────────────────────────────────

  @Get('sessions')
  @UseGuards(LectureCertificationsGuard)
  @ApiOperation({ summary: 'Sessions certifiantes, les plus récentes d’abord' })
  @ApiResponse({ status: 200, type: PaginatedSessionsDto })
  listerSessions(@Query() query: ListSessionsQueryDto): Promise<PaginatedSessionsDto> {
    return this.sessions.lister(query);
  }

  @Get('sessions/:id')
  @UseGuards(LectureCertificationsGuard)
  @ApiOperation({ summary: 'Une session : journées, réussites et certificats à demander' })
  @ApiResponse({ status: 200, type: SessionDetailDto })
  session(@Param('id', ParseUUIDPipe) id: string): Promise<SessionDetailDto> {
    return this.sessions.detail(id);
  }

  @Post('sessions')
  @UseGuards(GestionCertificationsGuard)
  @ApiOperation({ summary: 'Ouvrir une session' })
  @ApiResponse({ status: 201, type: SessionDetailDto })
  creerSession(@Body() dto: CreerSessionDto, @CurrentUser('id') acteurId: string): Promise<SessionDetailDto> {
    return this.sessions.creer(dto, acteurId);
  }

  @Put('sessions/:id')
  @UseGuards(GestionCertificationsGuard)
  @ApiOperation({ summary: 'Changer l’intitulé, les dates ou l’assiduité exigée' })
  @ApiResponse({ status: 200, type: SessionDetailDto })
  @ApiResponse({ status: 409, description: 'Version dépassée, journée hors des dates ou résultat déjà prononcé' })
  modifierSession(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ModifierSessionDto,
    @CurrentUser('id') acteurId: string,
  ): Promise<SessionDetailDto> {
    return this.sessions.modifier(id, dto, acteurId);
  }

  // ── Journées et présences ─────────────────────────────────────────────────

  @Post('sessions/:id/journees')
  @UseGuards(GestionCertificationsGuard)
  @ApiOperation({ summary: 'Ajouter des journées de présence' })
  @ApiResponse({ status: 201, type: SessionDetailDto })
  @ApiResponse({ status: 409, description: 'Journée déjà prévue, ou résultat déjà prononcé' })
  ajouterJournees(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AjouterJourneesDto,
    @CurrentUser('id') acteurId: string,
  ): Promise<SessionDetailDto> {
    return this.sessions.ajouterJournees(id, dto, acteurId);
  }

  @Delete('journees/:id')
  @UseGuards(GestionCertificationsGuard)
  @ApiOperation({ summary: 'Retirer une journée sans présence relevée' })
  @ApiResponse({ status: 200, type: SessionDetailDto })
  retirerJournee(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') acteurId: string,
  ): Promise<SessionDetailDto> {
    return this.sessions.retirerJournee(id, acteurId);
  }

  @Get('journees/:id/presences')
  @UseGuards(LectureCertificationsGuard)
  @ApiOperation({ summary: 'Feuille de présence d’une journée' })
  @ApiResponse({ status: 200, type: PaginatedPresencesDto })
  presences(@Param('id', ParseUUIDPipe) id: string, @Query() query: PaginationDto): Promise<PaginatedPresencesDto> {
    return this.sessions.presences(id, query);
  }

  @Put('journees/:id/presences')
  @HttpCode(204)
  @UseGuards(GestionCertificationsGuard)
  @ApiOperation({ summary: 'Relever ou corriger des présences' })
  @ApiResponse({ status: 409, description: 'Résultat du participant déjà prononcé' })
  relever(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RelevePresencesDto,
    @CurrentUser('id') acteurId: string,
  ): Promise<void> {
    return this.sessions.relever(id, dto, acteurId);
  }

  // ── Participants ──────────────────────────────────────────────────────────

  @Get('sessions/:id/participants')
  @UseGuards(LectureCertificationsGuard)
  @ApiOperation({ summary: 'Participants d’une session : assiduité, résultat et certificat' })
  @ApiResponse({ status: 200, type: PaginatedParticipantsDto })
  listerParticipants(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: ListParticipantsQueryDto,
  ): Promise<PaginatedParticipantsDto> {
    return this.participants.lister(id, query);
  }

  @Post('sessions/:id/participants')
  @UseGuards(GestionCertificationsGuard)
  @ApiOperation({ summary: 'Inscrire un participant (aucun compte nécessaire)' })
  @ApiResponse({ status: 201, type: ParticipantDto })
  @ApiResponse({ status: 409, description: 'Personne déjà inscrite à la session' })
  inscrire(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreerParticipantDto,
    @CurrentUser('id') acteurId: string,
  ): Promise<ParticipantDto> {
    return this.participants.inscrire(id, dto, acteurId);
  }

  @Get('participants/:id')
  @UseGuards(LectureCertificationsGuard)
  @ApiOperation({ summary: 'Un participant' })
  @ApiResponse({ status: 200, type: ParticipantDto })
  participant(@Param('id', ParseUUIDPipe) id: string): Promise<ParticipantDto> {
    return this.participants.detail(id);
  }

  @Put('participants/:id')
  @UseGuards(GestionCertificationsGuard)
  @ApiOperation({ summary: 'Corriger une fiche, avant le résultat' })
  @ApiResponse({ status: 200, type: ParticipantDto })
  modifierParticipant(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ModifierParticipantDto,
    @CurrentUser('id') acteurId: string,
  ): Promise<ParticipantDto> {
    return this.participants.modifier(id, dto, acteurId);
  }

  @Delete('participants/:id')
  @HttpCode(204)
  @UseGuards(GestionCertificationsGuard)
  @ApiOperation({ summary: 'Retirer une inscription faite par erreur, sans présence relevée' })
  retirerParticipant(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: VersionDto,
    @CurrentUser('id') acteurId: string,
  ): Promise<void> {
    return this.participants.retirer(id, query.version, acteurId);
  }

  @Post('participants/:id/resultat')
  @HttpCode(200)
  @UseGuards(GestionCertificationsGuard)
  @ApiOperation({ summary: 'Prononcer la réussite ou l’échec (motif)' })
  @ApiResponse({ status: 200, type: ParticipantDto })
  @ApiResponse({ status: 422, description: 'Assiduité insuffisante ou à relever, ou motif d’échec manquant' })
  prononcer(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: PrononcerResultatDto,
    @CurrentUser('id') acteurId: string,
  ): Promise<ParticipantDto> {
    return this.participants.prononcer(id, dto, acteurId);
  }

  @Delete('participants/:id/resultat')
  @UseGuards(GestionCertificationsGuard)
  @ApiOperation({ summary: 'Annuler un résultat prononcé par erreur' })
  @ApiResponse({ status: 200, type: ParticipantDto })
  @ApiResponse({ status: 409, description: 'Un certificat est en vigueur' })
  annulerResultat(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: VersionDto,
    @CurrentUser('id') acteurId: string,
  ): Promise<ParticipantDto> {
    return this.participants.annulerResultat(id, query.version, acteurId);
  }

  // ── Certificats ───────────────────────────────────────────────────────────

  @Post('sessions/:id/certificats')
  @HttpCode(200)
  @UseGuards(GestionCertificationsGuard)
  @ApiOperation({ summary: 'Demander les certificats des réussites qui n’en ont pas (50 par appel)' })
  @ApiResponse({ status: 200, type: CertificatsDemandesDto })
  @ApiResponse({ status: 409, description: 'Registre CERTIFICATS_CIP absent ou inactif' })
  demanderCertificats(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') acteurId: string,
  ): Promise<CertificatsDemandesDto> {
    return this.certificats.demander(id, acteurId);
  }
}
