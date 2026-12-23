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
import { PaginationDto } from '../../common/dto/pagination.dto';
import { RepondrePresentationDto } from './dto/presentation-notes.dto';
import {
  PaginatedPresentationsEtudiantResponseDto,
  PresentationEtudiantResponseDto,
} from './dto/presentation-notes.response.dto';
import { PresentationNotesService } from './presentation-notes.service';

/**
 * Notes présentées à l'étudiant connecté avant leur transmission à la section
 * (N-02b). Réservé au rôle ETUDIANT : un étudiant ne voit et ne répond qu'à
 * ses propres présentations.
 */
@ApiTags('Pédagogie — Présentation des notes (étudiant)')
@ApiBearerAuth('JWT')
@Roles('ETUDIANT')
@Controller({ path: 'presentations-notes', version: '1' })
export class PresentationsNotesEtudiantController {
  constructor(private readonly presentations: PresentationNotesService) {}

  @Get()
  @ApiOperation({
    summary: 'Consulter ses notes en cours de présentation, avec sa réponse (N-02b)',
    description: 'Présentations ouvertes, échéance la plus proche d’abord. Consultation journalisée.',
  })
  @ApiResponse({ status: 200, type: PaginatedPresentationsEtudiantResponseDto })
  findMine(
    @Query() query: PaginationDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<PaginatedPresentationsEtudiantResponseDto> {
    return this.presentations.mesPresentations(query, user);
  }

  @Post(':reponseId/reponse')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Valider ou contester ses notes présentées (N-02b)',
    description:
      'Une seule réponse, définitive, avant l’échéance. Une contestation est motivée ; l’enseignant est ' +
      'notifié et doit la traiter avant de transmettre le lot à la section.',
  })
  @ApiParam({ name: 'reponseId', format: 'uuid' })
  @ApiBody({ type: RepondrePresentationDto })
  @ApiResponse({ status: 200, type: PresentationEtudiantResponseDto })
  @ApiResponse({ status: 400, description: 'Contestation sans motif' })
  @ApiResponse({ status: 404, description: 'Présentation introuvable (ou d’un autre étudiant)' })
  @ApiResponse({ status: 409, description: 'Déjà répondu, délai expiré ou présentation close' })
  repondre(
    @Param('reponseId', ParseUUIDPipe) reponseId: string,
    @Body() dto: RepondrePresentationDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<PresentationEtudiantResponseDto> {
    return this.presentations.repondre(reponseId, dto, user);
  }
}
