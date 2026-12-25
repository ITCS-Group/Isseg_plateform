import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { DemandesDocumentsService } from './demandes-documents.service';
import { InstructionDemandeGuard, LectureDemandeGuard } from './documents-officiels.guards';
import {
  AnnulationDto,
  ConformiteDemandeDocumentDto,
  ContenuDemandeDocumentDto,
  CreerDemandeDocumentDto,
  DelivranceDto,
  DemandeDocumentDetailDto,
  ListDemandesDocumentsQueryDto,
  MesDemandesDocumentsQueryDto,
  PaginatedDemandesDocumentsResponseDto,
  PaiementDemandeDocumentDto,
  RejetDto,
  VersionDemandeDocumentDto,
} from './dto/demandes-documents.dto';

/**
 * Demandes de documents officiels (chantier S-05) : attestations, certificat
 * de scolarité, relevé en extrait annuel. Rôles configurables
 * (`DOCUMENTS_OFFICIELS_ROLES_*`) : gardes dédiées, `@Roles()` vide. Les
 * routes `mes-demandes` sont déclarées avant `:id`. Le PDF se lit par
 * `GET /documents/:id` puis `GET /fichiers/:fichierId/contenu`.
 */
@ApiTags('Scolarité — Documents officiels (S-05)')
@ApiBearerAuth('JWT')
@Roles()
@ApiResponse({ status: 403, description: 'Rôle non autorisé' })
@Controller({ path: 'demandes-documents', version: '1' })
export class DemandesDocumentsController {
  constructor(private readonly demandes: DemandesDocumentsService) {}

  @Post()
  @UseGuards(InstructionDemandeGuard)
  @ApiOperation({ summary: 'Déposer une demande pour un étudiant (par matricule) ; l’étudiant est notifié' })
  @ApiBody({ type: CreerDemandeDocumentDto })
  @ApiResponse({ status: 201, type: DemandeDocumentDetailDto })
  @ApiResponse({ status: 404, description: 'Matricule inconnu' })
  @ApiResponse({ status: 422, description: 'Aucune inscription de l’étudiant pour l’année' })
  creer(
    @Body() dto: CreerDemandeDocumentDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<DemandeDocumentDetailDto> {
    return this.demandes.creer(dto, user);
  }

  @Get()
  @UseGuards(LectureDemandeGuard)
  @ApiOperation({ summary: 'Demandes de documents (filtres statut, type, étudiant, recherche ; paginé)' })
  @ApiResponse({ status: 200, type: PaginatedDemandesDocumentsResponseDto })
  lister(@Query() query: ListDemandesDocumentsQueryDto): Promise<PaginatedDemandesDocumentsResponseDto> {
    return this.demandes.lister(query);
  }

  @Post('mes-demandes')
  @Roles('ETUDIANT')
  @ApiOperation({ summary: 'Demander un document pour soi-même ; la Scolarité est notifiée' })
  @ApiBody({ type: ContenuDemandeDocumentDto })
  @ApiResponse({ status: 201, type: DemandeDocumentDetailDto })
  @ApiResponse({
    status: 422,
    description: 'Aucune inscription pour l’année, ou trop de demandes en cours déposées par l’étudiant',
  })
  creerPourMoi(
    @Body() dto: ContenuDemandeDocumentDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<DemandeDocumentDetailDto> {
    return this.demandes.creerPourMoi(dto, user);
  }

  @Get('mes-demandes')
  @Roles('ETUDIANT')
  @ApiOperation({ summary: 'Demandes de documents de l’étudiant connecté (paginé)' })
  @ApiResponse({ status: 200, type: PaginatedDemandesDocumentsResponseDto })
  miennes(
    @Query() query: MesDemandesDocumentsQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<PaginatedDemandesDocumentsResponseDto> {
    return this.demandes.miennes(query, user);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Détail d’une demande et son journal',
    description: 'Rôles d’instruction ou de lecture, ou l’étudiant concerné ; 404 pour tout autre compte.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: DemandeDocumentDetailDto })
  detail(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<DemandeDocumentDetailDto> {
    return this.demandes.detail(id, user);
  }

  @Post(':id/conformite')
  @HttpCode(200)
  @UseGuards(InstructionDemandeGuard)
  @ApiOperation({ summary: 'Déclarer la demande conforme (mention complémentaire facultative)' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: ConformiteDemandeDocumentDto })
  @ApiResponse({ status: 200, type: DemandeDocumentDetailDto })
  @ApiResponse({ status: 409, description: 'Demande déjà instruite, ou modifiée entre-temps' })
  conformite(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ConformiteDemandeDocumentDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<DemandeDocumentDetailDto> {
    return this.demandes.constaterConformite(id, dto, user);
  }

  @Post(':id/paiement')
  @HttpCode(200)
  @UseGuards(InstructionDemandeGuard)
  @ApiOperation({ summary: 'Constater le paiement (reçu) d’une demande conforme d’un type payant' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: PaiementDemandeDocumentDto })
  @ApiResponse({ status: 200, type: DemandeDocumentDetailDto })
  @ApiResponse({
    status: 409,
    description:
      'Demande non conforme ou type non payant, reçu déjà utilisé, ou demande modifiée entre-temps',
  })
  paiement(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: PaiementDemandeDocumentDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<DemandeDocumentDetailDto> {
    return this.demandes.constaterPaiement(id, dto, user);
  }

  @Post(':id/generation')
  @HttpCode(200)
  @UseGuards(InstructionDemandeGuard)
  @ApiOperation({
    summary: 'Générer le document numéroté (B-06) d’une demande prête',
    description:
      'Conforme (type gratuit) ou paiement constaté (type payant). Matricule exigé ; régularité pour les ' +
      'types configurés. Le relevé est produit par N-08.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: VersionDemandeDocumentDto })
  @ApiResponse({ status: 200, type: DemandeDocumentDetailDto })
  @ApiResponse({
    status: 409,
    description:
      'Demande pas prête ou déjà générée, étudiant non régulier ou sans matricule, registre absent, ' +
      'résultats non clôturés (relevé), ou demande modifiée entre-temps',
  })
  generer(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: VersionDemandeDocumentDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<DemandeDocumentDetailDto> {
    return this.demandes.generer(id, dto, user);
  }

  @Post(':id/delivrance')
  @HttpCode(200)
  @UseGuards(InstructionDemandeGuard)
  @ApiOperation({ summary: 'Délivrer le document (PDF archivé) : à qui, par qui, quand' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: DelivranceDto })
  @ApiResponse({ status: 200, type: DemandeDocumentDetailDto })
  @ApiResponse({ status: 409, description: 'Document non généré ou PDF non archivé, ou demande modifiée' })
  delivrer(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DelivranceDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<DemandeDocumentDetailDto> {
    return this.demandes.delivrer(id, dto, user);
  }

  @Post(':id/rejet')
  @HttpCode(200)
  @UseGuards(InstructionDemandeGuard)
  @ApiOperation({ summary: 'Rejeter la demande (motif obligatoire), avant la génération du document' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: RejetDto })
  @ApiResponse({ status: 200, type: DemandeDocumentDetailDto })
  @ApiResponse({ status: 409, description: 'Demande terminée, document déjà numéroté, ou demande modifiée' })
  rejeter(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RejetDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<DemandeDocumentDetailDto> {
    return this.demandes.rejeter(id, dto, user);
  }

  @Post(':id/annulation')
  @HttpCode(200)
  @UseGuards(InstructionDemandeGuard)
  @ApiOperation({
    summary: 'Annuler un document déjà numéroté (motif obligatoire), délivré ou non',
    description:
      'Le document est révoqué : la vérification publique le déclare non valide. Le reçu est libéré pour ' +
      'une nouvelle demande. Un relevé de notes doit d’abord avoir été remplacé ou révoqué.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: AnnulationDto })
  @ApiResponse({ status: 200, type: DemandeDocumentDetailDto })
  @ApiResponse({
    status: 409,
    description: 'Aucun document numéroté, relevé encore valide, ou demande modifiée',
  })
  annuler(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AnnulationDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<DemandeDocumentDetailDto> {
    return this.demandes.annuler(id, dto, user);
  }
}
