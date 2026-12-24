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
import {
  CloreSignalementDto,
  ContenuSignalementDto,
  CreerSignalementDto,
  ListSignalementsQueryDto,
  MesSignalementsQueryDto,
  PaginatedSignalementsResponseDto,
  SignalementDetailDto,
  TransmettreSignalementDto,
} from './dto/signalements.dto';
import { InstructionSignalementGuard, LectureSignalementGuard } from './signalements.guards';
import { SignalementsService } from './signalements.service';

/**
 * Signalements d'état civil et de bourse (chantier S-09). Rôles configurables
 * (`SIGNALEMENT_ROLES_*`) : gardes dédiées, `@Roles()` vide. Les routes
 * `mes-signalements` sont déclarées avant `:id`.
 */
@ApiTags('Scolarité — Signalements (état civil, bourses)')
@ApiBearerAuth('JWT')
@Roles()
@ApiResponse({ status: 403, description: 'Rôle non autorisé' })
@Controller({ path: 'signalements-scolarite', version: '1' })
export class SignalementsController {
  constructor(private readonly signalements: SignalementsService) {}

  @Post()
  @UseGuards(InstructionSignalementGuard)
  @ApiOperation({
    summary: 'Ouvrir un signalement pour un étudiant (par matricule) ; l’étudiant est notifié',
  })
  @ApiBody({ type: CreerSignalementDto })
  @ApiResponse({ status: 201, type: SignalementDetailDto })
  @ApiResponse({ status: 400, description: 'Contenu incohérent avec le type, ou champ inconnu' })
  @ApiResponse({ status: 404, description: 'Matricule inconnu' })
  creer(
    @Body() dto: CreerSignalementDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<SignalementDetailDto> {
    return this.signalements.creer(dto, user);
  }

  @Get()
  @UseGuards(LectureSignalementGuard)
  @ApiOperation({ summary: 'Signalements (filtres statut, type, étudiant, recherche ; paginé)' })
  @ApiResponse({ status: 200, type: PaginatedSignalementsResponseDto })
  lister(@Query() query: ListSignalementsQueryDto): Promise<PaginatedSignalementsResponseDto> {
    return this.signalements.lister(query);
  }

  @Post('mes-signalements')
  @Roles('ETUDIANT')
  @ApiOperation({ summary: 'Déposer un signalement pour soi-même ; la Scolarité est notifiée' })
  @ApiBody({ type: ContenuSignalementDto })
  @ApiResponse({ status: 201, type: SignalementDetailDto })
  @ApiResponse({ status: 400, description: 'Contenu incohérent avec le type, ou champ inconnu' })
  @ApiResponse({ status: 422, description: 'Trop de signalements en cours déposés par l’étudiant' })
  creerPourMoi(
    @Body() dto: ContenuSignalementDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<SignalementDetailDto> {
    return this.signalements.creerPourMoi(dto, user);
  }

  @Get('mes-signalements')
  @Roles('ETUDIANT')
  @ApiOperation({ summary: 'Signalements concernant l’étudiant connecté (paginé)' })
  @ApiResponse({ status: 200, type: PaginatedSignalementsResponseDto })
  miens(
    @Query() query: MesSignalementsQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<PaginatedSignalementsResponseDto> {
    return this.signalements.miens(query, user);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Détail d’un signalement',
    description: 'Rôles de lecture, ou l’étudiant concerné ; 404 pour tout autre compte.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: SignalementDetailDto })
  detail(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<SignalementDetailDto> {
    return this.signalements.detail(id, user);
  }

  @Post(':id/transmission')
  @HttpCode(200)
  @UseGuards(InstructionSignalementGuard)
  @ApiOperation({
    summary: 'Transmettre le signalement (service des examens par défaut pour l’état civil)',
    description:
      'Transmission tracée (date, auteur, destinataire en texte libre) ; signalement ouvert seulement.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: TransmettreSignalementDto })
  @ApiResponse({ status: 200, type: SignalementDetailDto })
  @ApiResponse({ status: 409, description: 'Signalement déjà transmis ou clos, ou modifié entre-temps' })
  @ApiResponse({ status: 422, description: 'Aucun destinataire saisi ni configuré pour ce type' })
  transmettre(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: TransmettreSignalementDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<SignalementDetailDto> {
    return this.signalements.transmettre(id, dto, user);
  }

  @Post(':id/cloture')
  @HttpCode(200)
  @UseGuards(InstructionSignalementGuard)
  @ApiOperation({ summary: 'Clore le signalement (motif obligatoire), ouvert ou transmis' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: CloreSignalementDto })
  @ApiResponse({ status: 200, type: SignalementDetailDto })
  @ApiResponse({ status: 409, description: 'Signalement déjà clos, ou modifié entre-temps' })
  clore(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CloreSignalementDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<SignalementDetailDto> {
    return this.signalements.clore(id, dto, user);
  }
}
