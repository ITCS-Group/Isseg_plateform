import { Body, Controller, Get, Param, ParseUUIDPipe, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import {
  ListMaquettesQueryDto,
  ListParametresCalculQueryDto,
  MaquetteCoursDto,
  MaquetteCoursResponseDto,
  PaginatedMaquettesResponseDto,
  PaginatedParametresCalculResponseDto,
  ParametresCalculDto,
  ParametresCalculResponseDto,
} from './dto/parametres-calcul.dto';
import { ParametresCalculService } from './parametres-calcul.service';

/**
 * Écriture : DGA Études seule (décision D-03 : « saisie par programme »).
 * Lecture : rôles qui consultent ou expliquent les résultats ; ces règles ne
 * contiennent aucune donnée nominative.
 */
export const ROLES_LECTURE_PARAMETRES = [
  'DGA_ETUDES',
  'SCOLARITE',
  'DIRECTEUR_GENERAL',
  'CHEF_DEPARTEMENT',
  'CHEF_SECTION',
  'SECRETAIRE_DEPARTEMENT',
];

@ApiTags('Pédagogie — Paramètres de calcul des résultats (N-07)')
@ApiBearerAuth('JWT')
@Roles('DGA_ETUDES')
@Controller({ path: 'parametres-calcul-resultats', version: '1' })
export class ParametresCalculController {
  constructor(private readonly service: ParametresCalculService) {}

  @Get()
  @Roles(...ROLES_LECTURE_PARAMETRES)
  @ApiOperation({ summary: 'Lister les paramètres de calcul, filtrables par filière et par année' })
  @ApiResponse({ status: 200, type: PaginatedParametresCalculResponseDto })
  lister(@Query() query: ListParametresCalculQueryDto): Promise<PaginatedParametresCalculResponseDto> {
    return this.service.lister(query);
  }

  @Get(':filiereId/:anneeId')
  @Roles(...ROLES_LECTURE_PARAMETRES)
  @ApiOperation({ summary: 'Paramètres de calcul d’une filière pour une année' })
  @ApiParam({ name: 'filiereId', format: 'uuid' })
  @ApiParam({ name: 'anneeId', format: 'uuid' })
  @ApiResponse({ status: 200, type: ParametresCalculResponseDto })
  @ApiResponse({ status: 404, description: 'Aucun paramètre saisi' })
  lire(
    @Param('filiereId', ParseUUIDPipe) filiereId: string,
    @Param('anneeId', ParseUUIDPipe) anneeId: string,
  ): Promise<ParametresCalculResponseDto> {
    return this.service.lire(filiereId, anneeId);
  }

  @Put(':filiereId/:anneeId')
  @ApiOperation({
    summary: 'Saisir ou remplacer les paramètres de calcul d’une filière pour une année (DGA Études)',
    description:
      'Pondération des types d’épreuve, arrondi, seuil de validation, règle de rattrapage, traitement ' +
      'd’une note manquante et mentions. Aucune valeur par défaut (D-03). Remplacer des paramètres ' +
      'existants exige la version lue. Journalisé.',
  })
  @ApiParam({ name: 'filiereId', format: 'uuid' })
  @ApiParam({ name: 'anneeId', format: 'uuid' })
  @ApiBody({ type: ParametresCalculDto })
  @ApiResponse({ status: 200, type: ParametresCalculResponseDto })
  @ApiResponse({ status: 400, description: 'Poids tous nuls, mentions en double' })
  @ApiResponse({ status: 404, description: 'Filière ou année introuvable' })
  @ApiResponse({ status: 409, description: 'Version absente ou périmée' })
  enregistrer(
    @Param('filiereId', ParseUUIDPipe) filiereId: string,
    @Param('anneeId', ParseUUIDPipe) anneeId: string,
    @Body() dto: ParametresCalculDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<ParametresCalculResponseDto> {
    return this.service.enregistrer(filiereId, anneeId, dto, user);
  }
}

@ApiTags('Pédagogie — Maquette des cours (N-07)')
@ApiBearerAuth('JWT')
@Roles('DGA_ETUDES')
@Controller({ path: 'maquettes-cours', version: '1' })
export class MaquettesCoursController {
  constructor(private readonly service: ParametresCalculService) {}

  @Get()
  @Roles(...ROLES_LECTURE_PARAMETRES)
  @ApiOperation({ summary: 'Cours d’une classe avec leur coefficient et leurs crédits (nuls si non saisis)' })
  @ApiResponse({ status: 200, type: PaginatedMaquettesResponseDto })
  lister(@Query() query: ListMaquettesQueryDto): Promise<PaginatedMaquettesResponseDto> {
    return this.service.listerMaquettes(query);
  }

  @Put(':coursClasseId')
  @ApiOperation({ summary: 'Saisir ou remplacer le coefficient et les crédits d’un cours d’une classe' })
  @ApiParam({ name: 'coursClasseId', format: 'uuid' })
  @ApiBody({ type: MaquetteCoursDto })
  @ApiResponse({ status: 200, type: MaquetteCoursResponseDto })
  @ApiResponse({ status: 404, description: 'CoursClasse introuvable' })
  enregistrer(
    @Param('coursClasseId', ParseUUIDPipe) coursClasseId: string,
    @Body() dto: MaquetteCoursDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<MaquetteCoursResponseDto> {
    return this.service.enregistrerMaquette(coursClasseId, dto, user);
  }
}
