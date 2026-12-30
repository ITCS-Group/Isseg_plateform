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
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { DecisionAdmissionGuard, GestionAdmissionGuard, LectureAdmissionGuard } from './admission-master.guards';
import { CampagnesService } from './campagnes.service';
import { CandidaturesService } from './candidatures.service';
import {
  CampagneDetailDto,
  CandidatureDetailDto,
  CreerCampagneDto,
  CreerCandidatureDto,
  DeciderCandidatureDto,
  ListCampagnesQueryDto,
  ListCandidaturesQueryDto,
  ModifierCampagneDto,
  ModifierCandidatureDto,
  PaginatedCampagnesDto,
  PaginatedCandidaturesDto,
  RecevabiliteDto,
  RecevoirPieceDto,
  RetirerCandidatureDto,
  RetirerPieceQueryDto,
  SaisirNotesDto,
} from './dto/admission-master.dto';

@ApiTags('Admission en master')
@ApiBearerAuth('JWT')
@Controller({ path: 'admissions-master', version: '1' })
export class AdmissionMasterController {
  constructor(
    private readonly campagnes: CampagnesService,
    private readonly candidatures: CandidaturesService,
  ) {}

  // ── Campagnes ─────────────────────────────────────────────────────────────

  @Get('campagnes')
  @UseGuards(LectureAdmissionGuard)
  @ApiOperation({ summary: 'Campagnes d’admission, les plus récentes d’abord' })
  @ApiResponse({ status: 200, type: PaginatedCampagnesDto })
  listerCampagnes(@Query() query: ListCampagnesQueryDto): Promise<PaginatedCampagnesDto> {
    return this.campagnes.lister(query);
  }

  @Get('campagnes/:id')
  @UseGuards(LectureAdmissionGuard)
  @ApiOperation({ summary: 'Une campagne : pièces demandées et nombre de candidatures par statut' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: CampagneDetailDto })
  campagne(@Param('id', ParseUUIDPipe) id: string): Promise<CampagneDetailDto> {
    return this.campagnes.detail(id);
  }

  @Post('campagnes')
  @UseGuards(GestionAdmissionGuard)
  @ApiOperation({ summary: 'Ouvrir la campagne d’un programme pour une année' })
  @ApiResponse({ status: 201, type: CampagneDetailDto })
  @ApiResponse({ status: 409, description: 'Campagne déjà ouverte pour ce programme et cette année' })
  creerCampagne(@Body() dto: CreerCampagneDto, @CurrentUser('id') acteurId: string): Promise<CampagneDetailDto> {
    return this.campagnes.creer(dto, acteurId);
  }

  @Put('campagnes/:id')
  @UseGuards(GestionAdmissionGuard)
  @ApiOperation({ summary: 'Changer les places, la date limite, les frais ou les pièces' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: CampagneDetailDto })
  @ApiResponse({ status: 409, description: 'Version dépassée, moins de places que d’admis, ou pièce déjà reçue' })
  modifierCampagne(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ModifierCampagneDto,
    @CurrentUser('id') acteurId: string,
  ): Promise<CampagneDetailDto> {
    return this.campagnes.modifier(id, dto, acteurId);
  }

  // ── Candidatures ──────────────────────────────────────────────────────────

  @Get('campagnes/:id/candidatures')
  @UseGuards(LectureAdmissionGuard)
  @ApiOperation({ summary: 'Candidatures d’une campagne, par nom ou par moyenne' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: PaginatedCandidaturesDto })
  listerCandidatures(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: ListCandidaturesQueryDto,
  ): Promise<PaginatedCandidaturesDto> {
    return this.candidatures.lister(id, query);
  }

  @Post('campagnes/:id/candidatures')
  @UseGuards(GestionAdmissionGuard)
  @ApiOperation({ summary: 'Enregistrer une candidature' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 201, type: CandidatureDetailDto })
  @ApiResponse({ status: 409, description: 'Cette personne a déjà une candidature' })
  @ApiResponse({ status: 422, description: 'Dépôts clos, ou frais non remboursables non acceptés' })
  creerCandidature(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreerCandidatureDto,
    @CurrentUser('id') acteurId: string,
  ): Promise<CandidatureDetailDto> {
    return this.candidatures.creer(id, dto, acteurId);
  }

  @Get('candidatures/:id')
  @UseGuards(LectureAdmissionGuard)
  @ApiOperation({ summary: 'Une candidature : pièces, notes, ce qui manque et historique' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: CandidatureDetailDto })
  candidature(@Param('id', ParseUUIDPipe) id: string): Promise<CandidatureDetailDto> {
    return this.candidatures.detail(id);
  }

  @Put('candidatures/:id')
  @UseGuards(GestionAdmissionGuard)
  @ApiOperation({ summary: 'Corriger l’identité, le diplôme ou le reçu, avant recevabilité' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: CandidatureDetailDto })
  @ApiResponse({ status: 409, description: 'Statut ou version incompatible, ou personne déjà candidate' })
  modifierCandidature(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ModifierCandidatureDto,
    @CurrentUser('id') acteurId: string,
  ): Promise<CandidatureDetailDto> {
    return this.candidatures.modifier(id, dto, acteurId);
  }

  @Post('candidatures/:id/pieces')
  @HttpCode(200)
  @UseGuards(GestionAdmissionGuard)
  @ApiOperation({ summary: 'Constater la réception d’une pièce, avec ou sans scan' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: CandidatureDetailDto })
  recevoirPiece(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RecevoirPieceDto,
    @CurrentUser('id') acteurId: string,
  ): Promise<CandidatureDetailDto> {
    return this.candidatures.recevoirPiece(id, dto, acteurId);
  }

  @Delete('candidatures/:id/pieces/:pieceId')
  @UseGuards(GestionAdmissionGuard)
  @ApiOperation({ summary: 'Annuler la réception d’une pièce constatée par erreur' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiParam({ name: 'pieceId', format: 'uuid' })
  @ApiResponse({ status: 200, type: CandidatureDetailDto })
  retirerPiece(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('pieceId', ParseUUIDPipe) pieceId: string,
    @Query() query: RetirerPieceQueryDto,
    @CurrentUser('id') acteurId: string,
  ): Promise<CandidatureDetailDto> {
    return this.candidatures.retirerPiece(id, pieceId, query.version, acteurId);
  }

  @Post('candidatures/:id/recevabilite')
  @HttpCode(200)
  @UseGuards(GestionAdmissionGuard)
  @ApiOperation({ summary: 'Déclarer le dossier recevable (complet) ou irrecevable (motif)' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: CandidatureDetailDto })
  @ApiResponse({ status: 422, description: 'Dossier incomplet : la réponse dit ce qui manque' })
  recevabilite(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RecevabiliteDto,
    @CurrentUser('id') acteurId: string,
  ): Promise<CandidatureDetailDto> {
    return this.candidatures.recevabilite(id, dto, acteurId);
  }

  @Post('candidatures/:id/notes')
  @HttpCode(200)
  @UseGuards(GestionAdmissionGuard)
  @ApiOperation({ summary: 'Saisir ou corriger les notes des tests, avant la décision' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: CandidatureDetailDto })
  noter(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SaisirNotesDto,
    @CurrentUser('id') acteurId: string,
  ): Promise<CandidatureDetailDto> {
    return this.candidatures.noter(id, dto, acteurId);
  }

  @Post('candidatures/:id/decision')
  @HttpCode(200)
  @UseGuards(DecisionAdmissionGuard)
  @ApiOperation({ summary: 'Admettre, mettre en liste d’attente ou ne pas admettre' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: CandidatureDetailDto })
  @ApiResponse({ status: 409, description: 'Plus de place, statut ou version incompatible' })
  @ApiResponse({ status: 422, description: 'Moyenne insuffisante, note absente ou motif manquant' })
  decider(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DeciderCandidatureDto,
    @CurrentUser('id') acteurId: string,
  ): Promise<CandidatureDetailDto> {
    return this.candidatures.decider(id, dto, acteurId);
  }

  @Post('candidatures/:id/retrait')
  @HttpCode(200)
  @UseGuards(GestionAdmissionGuard)
  @ApiOperation({ summary: 'Enregistrer le désistement du candidat' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: CandidatureDetailDto })
  retirer(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RetirerCandidatureDto,
    @CurrentUser('id') acteurId: string,
  ): Promise<CandidatureDetailDto> {
    return this.candidatures.retirer(id, dto, acteurId);
  }
}
