import { Controller, Get, Param, ParseUUIDPipe } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../auth/interfaces/auth.interfaces';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { EtatMoodleResponseDto, LienMoodleResponseDto } from './dto/lien-moodle.response.dto';
import { LienMoodleService, ROLES_LIEN_MOODLE } from './lien-moodle.service';

/**
 * Lien Moodle d'un cours-classe. Porté par le module Moodle (et non par
 * `pedagogie/cours-classe`) pour que l'intégration reste débranchable d'un
 * bloc ; le chemin prolonge celui des cours-classes.
 */
@ApiTags('LMS Moodle')
@ApiBearerAuth('JWT')
@Controller({ path: 'cours-classes', version: '1' })
export class LienMoodleController {
  constructor(private readonly lienMoodleService: LienMoodleService) {}

  // ── GET /api/v1/cours-classes/:id/lien-moodle ─────────────────────────────

  @Get(':id/lien-moodle')
  @Roles(...ROLES_LIEN_MOODLE)
  @ApiOperation({
    summary: "Adresse du cours Moodle d'un cours-classe",
    description:
      "Ouvert aux rôles pédagogiques de lecture (ADMIN, DGA_ETUDES, CHEF_DEPARTEMENT), à " +
      "l'enseignant du cours et aux étudiants actifs de la classe.",
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: LienMoodleResponseDto })
  @ApiResponse({ status: 403, description: "Ni enseignant du cours, ni étudiant de la classe" })
  @ApiResponse({
    status: 404,
    description: 'Cours-classe introuvable, ou lien indisponible (option désactivée, cours non synchronisé)',
  })
  lien(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<LienMoodleResponseDto> {
    return this.lienMoodleService.lien(id, user);
  }

  // ── GET /api/v1/cours-classes/:id/etat-moodle ─────────────────────────────

  @Get(':id/etat-moodle')
  @Roles(...ROLES_LIEN_MOODLE)
  @ApiOperation({
    summary: "Où en est le cours Moodle d'un cours-classe",
    description:
      'Même accès que le lien. Suit le cours et l’inscription de son enseignant, jusqu’à leur ' +
      'traitement par le worker ; ne répond pas 404 quand le cours n’est pas encore dans Moodle.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: EtatMoodleResponseDto })
  @ApiResponse({ status: 403, description: "Ni enseignant du cours, ni étudiant de la classe" })
  @ApiResponse({ status: 404, description: 'Cours-classe introuvable' })
  etat(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<EtatMoodleResponseDto> {
    return this.lienMoodleService.etat(id, user);
  }
}
