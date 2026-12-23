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
} from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { ListPresentationQueryDto } from './dto/list-presentation-query.dto';
import { TraiterContestationDto } from './dto/presentation-notes.dto';
import { EtatPresentationResponseDto } from './dto/presentation-notes.response.dto';
import { PresentationNotesService } from './presentation-notes.service';

/**
 * Présentation des notes d'un lot aux étudiants, côté enseignant et
 * encadrement (N-02b). Contrôleur distinct de `LotNotesController` (même
 * préfixe `lots-notes`) pour isoler le chantier.
 */
@ApiTags('Pédagogie — Lots de notes (circuit de validation)')
@ApiBearerAuth('JWT')
@Roles('ADMIN')
@Controller({ path: 'lots-notes', version: '1' })
export class PresentationLotNotesController {
  constructor(private readonly presentations: PresentationNotesService) {}

  @Get(':id/presentation')
  @Roles(
    'ADMIN',
    'DGA_ETUDES',
    'DIRECTEUR_GENERAL',
    'CHEF_DEPARTEMENT',
    'SECRETAIRE_DEPARTEMENT',
    'CHEF_SECTION',
    'ENSEIGNANT',
  )
  @ApiOperation({
    summary: 'État de la présentation des notes aux étudiants et leurs réponses (N-02b)',
    description:
      'Dernière présentation du lot (échéance, compteurs) et réponses des étudiants, paginées par nom, ' +
      'filtrables par réponse. Sans les valeurs des notes. ADMIN, DGA_ETUDES et DIRECTEUR_GENERAL voient ' +
      'tout lot ; CHEF_DEPARTEMENT, SECRETAIRE_DEPARTEMENT et CHEF_SECTION ceux de leur périmètre (B-03) ; ' +
      'ENSEIGNANT ceux de ses cours. Consultation journalisée.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: EtatPresentationResponseDto })
  @ApiResponse({ status: 404, description: 'Lot introuvable ou hors périmètre' })
  etat(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: ListPresentationQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<EtatPresentationResponseDto> {
    return this.presentations.etat(id, query, user);
  }

  @Post(':id/presentation/contestations/:reponseId/traitement')
  @HttpCode(HttpStatus.OK)
  @Roles('ENSEIGNANT')
  @ApiOperation({
    summary: 'Répondre à la contestation d’un étudiant pendant la présentation (N-02b)',
    description:
      'Réservé à l’enseignant titulaire du cours. Une contestation non traitée bloque la transmission ' +
      'du lot à la section ; pour corriger une note, renvoyer plutôt le lot en saisie.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiParam({ name: 'reponseId', format: 'uuid' })
  @ApiBody({ type: TraiterContestationDto })
  @ApiResponse({ status: 200, description: 'Contestation traitée' })
  @ApiResponse({ status: 403, description: 'Pas le titulaire du cours' })
  @ApiResponse({ status: 404, description: 'Lot introuvable, ou réponse hors de la présentation en cours' })
  @ApiResponse({
    status: 409,
    description: 'Lot hors présentation, ou réponse non contestée ou déjà traitée',
  })
  traiterContestation(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('reponseId', ParseUUIDPipe) reponseId: string,
    @Body() dto: TraiterContestationDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<{ reponseId: string; traiteeLe: Date }> {
    return this.presentations.traiterContestation(id, reponseId, dto, user);
  }
}
