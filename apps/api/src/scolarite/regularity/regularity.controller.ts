import { Controller, Get, Param } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiExtraModels,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
  getSchemaPath,
} from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { RegularityService } from './regularity.service';
import {
  RegularityStatusMinimalResponseDto,
  RegularityStatusResponseDto,
} from './dto/regularity-status.response.dto';

/**
 * Producteur du contrat inter-modules "statut de régularité" (cf. CLAUDE.md
 * § Scolarité ↔ Bibliothèque). Exposé en HTTP pour les appelants externes
 * / documentation Swagger ; les modules internes au même monolithe (ex.
 * Bibliothèque) doivent injecter RegularityService directement plutôt que
 * de passer par cette route.
 */
@ApiTags('Régularité')
@ApiBearerAuth('JWT')
@Roles('ADMIN', 'SCOLARITE', 'BIBLIOTHECAIRE')
@ApiExtraModels(RegularityStatusResponseDto, RegularityStatusMinimalResponseDto)
@Controller({ path: 'etudiants', version: '1' })
export class RegularityController {
  constructor(private readonly regularityService: RegularityService) {}

  // ── GET /api/v1/etudiants/:matricule/statut-regularite ───────────────────

  @Get(':matricule/statut-regularite')
  @ApiOperation({
    summary: "Vérifier la régularité (preuve de paiement Parcoursup, abandon) d'un étudiant",
  })
  @ApiParam({ name: 'matricule', description: 'Matricule ISSEG de l’étudiant' })
  @ApiOkResponse({
    description:
      'ADMIN et SCOLARITE : réponse complète (motif, date de paiement du reçu Parcoursup). ' +
      'Autres rôles autorisés (BIBLIOTHECAIRE) : `{ isRegular }` uniquement.',
    schema: {
      oneOf: [
        { $ref: getSchemaPath(RegularityStatusResponseDto) },
        { $ref: getSchemaPath(RegularityStatusMinimalResponseDto) },
      ],
    },
  })
  @ApiResponse({ status: 404, description: 'Étudiant introuvable' })
  getRegularityStatus(
    @Param('matricule') matricule: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<RegularityStatusResponseDto | RegularityStatusMinimalResponseDto> {
    // Consultation journalisée (donnée financière) et réponse réduite selon
    // le rôle, cf. consultRegularity.
    return this.regularityService.consultRegularity(matricule, user);
  }
}
