import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import {
  AnneeOptionnelleQueryDto,
  AnneeQueryDto,
  PaginatedResultatsClasseResponseDto,
  ResultatAnnuelResponseDto,
  ResultatsClasseQueryDto,
} from './dto/resultats-annuels.dto';
import { ResultatsAnnuelsService } from './resultats-annuels.service';

/** Rôles de consultation (périmètre B-03 pour les rôles de département et de section). */
export const ROLES_CONSULTATION_RESULTATS = [
  'SCOLARITE',
  'DGA_ETUDES',
  'DIRECTEUR_GENERAL',
  'CHEF_DEPARTEMENT',
  'CHEF_SECTION',
  'SECRETAIRE_DEPARTEMENT',
];

/**
 * Résultats annuels (N-07) : moyennes, mentions, crédits, dettes, calculés à
 * partir des notes publiées. Chaque lecture est journalisée.
 */
@ApiTags('Pédagogie — Résultats annuels (N-07)')
@ApiBearerAuth('JWT')
@Roles(...ROLES_CONSULTATION_RESULTATS)
@Controller({ path: 'resultats-annuels', version: '1' })
export class ResultatsAnnuelsController {
  constructor(private readonly service: ResultatsAnnuelsService) {}

  // Déclarée avant `etudiants/:etudiantId` par lisibilité (chemins distincts).
  @Get('moi')
  @Roles('ETUDIANT')
  @ApiOperation({
    summary: 'Mes résultats annuels : moyennes, mention, crédits, dettes, progression vers le diplôme',
  })
  @ApiResponse({ status: 200, type: ResultatAnnuelResponseDto })
  @ApiResponse({ status: 404, description: 'Aucune inscription (pour l’année demandée)' })
  @ApiResponse({ status: 409, description: 'Paramètres de calcul ou maquette non saisis' })
  mesResultats(
    @Query() query: AnneeOptionnelleQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<ResultatAnnuelResponseDto> {
    return this.service.mesResultats(query.anneeId, user);
  }

  @Get('classes/:classeId')
  @ApiOperation({ summary: 'Résultats annuels des étudiants d’une classe (paginés, par nom)' })
  @ApiParam({ name: 'classeId', format: 'uuid' })
  @ApiResponse({ status: 200, type: PaginatedResultatsClasseResponseDto })
  @ApiResponse({ status: 404, description: 'Classe introuvable ou hors périmètre' })
  @ApiResponse({ status: 409, description: 'Paramètres de calcul ou maquette non saisis' })
  resultatsClasse(
    @Param('classeId', ParseUUIDPipe) classeId: string,
    @Query() query: ResultatsClasseQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<PaginatedResultatsClasseResponseDto> {
    return this.service.resultatsClasse(classeId, query, user);
  }

  @Get('etudiants/:etudiantId')
  @ApiOperation({ summary: 'Résultat annuel détaillé d’un étudiant' })
  @ApiParam({ name: 'etudiantId', format: 'uuid' })
  @ApiResponse({ status: 200, type: ResultatAnnuelResponseDto })
  @ApiResponse({ status: 404, description: 'Aucune inscription pour l’année, ou hors périmètre' })
  @ApiResponse({ status: 409, description: 'Paramètres de calcul ou maquette non saisis' })
  resultatEtudiant(
    @Param('etudiantId', ParseUUIDPipe) etudiantId: string,
    @Query() query: AnneeQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<ResultatAnnuelResponseDto> {
    return this.service.resultatEtudiant(etudiantId, query.anneeId, user);
  }
}
