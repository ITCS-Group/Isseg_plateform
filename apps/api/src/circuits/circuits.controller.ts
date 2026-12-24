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
import type { AuthenticatedUser } from '../auth/interfaces/auth.interfaces';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { SuiviCircuitsGuard } from './circuits.guards';
import { CircuitsService } from './circuits.service';
import {
  AnnulerInstanceCircuitDto,
  DeciderEtapeDto,
  DefinitionCircuitDto,
  InstanceCircuitDetailDto,
  InstanceCircuitDto,
  ListATraiterQueryDto,
  ListInstancesCircuitQueryDto,
  PaginatedInstancesCircuitResponseDto,
  RelancesCircuitResponseDto,
} from './dto/circuits.dto';

/**
 * Circuits paramétrables (chantier C-04). Les instances sont lancées par les
 * modules métier ; ces routes servent aux responsables des étapes (tout
 * compte authentifié, droits vérifiés par instance) et au suivi.
 */
@ApiTags('Circuits paramétrables')
@ApiBearerAuth('JWT')
@Controller({ path: 'circuits', version: '1' })
export class CircuitsController {
  constructor(private readonly circuits: CircuitsService) {}

  @Get('definitions')
  @ApiOperation({ summary: 'Circuits connus : étapes, nature, rôles responsables et délais appliqués' })
  @ApiResponse({ status: 200, type: [DefinitionCircuitDto] })
  definitions(): DefinitionCircuitDto[] {
    return this.circuits.definitions();
  }

  @Get('a-traiter')
  @ApiOperation({
    summary: 'Instances dont je suis responsable de l’étape en cours, échéance la plus proche d’abord',
  })
  @ApiResponse({ status: 200, type: PaginatedInstancesCircuitResponseDto })
  aTraiter(
    @Query() query: ListATraiterQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<PaginatedInstancesCircuitResponseDto> {
    return this.circuits.aTraiter(query, user);
  }

  @Get('instances')
  @UseGuards(SuiviCircuitsGuard)
  @ApiOperation({ summary: 'Suivi de toutes les instances (filtres circuit, statut, retard)' })
  @ApiResponse({ status: 200, type: PaginatedInstancesCircuitResponseDto })
  @ApiResponse({ status: 403, description: 'Rôle de suivi requis' })
  lister(@Query() query: ListInstancesCircuitQueryDto): Promise<PaginatedInstancesCircuitResponseDto> {
    return this.circuits.lister(query);
  }

  @Post('relances')
  @HttpCode(200)
  @UseGuards(SuiviCircuitsGuard)
  @ApiOperation({
    summary: 'Relancer les responsables des étapes en retard',
    description:
      'Au plus une relance par étape et par intervalle configuré (CIRCUITS_RELANCE_INTERVALLE_JOURS).',
  })
  @ApiResponse({ status: 200, type: RelancesCircuitResponseDto })
  @ApiResponse({ status: 403, description: 'Rôle de suivi requis' })
  relancer(@CurrentUser() user: AuthenticatedUser): Promise<RelancesCircuitResponseDto> {
    return this.circuits.relancer(user.id);
  }

  @Get('instances/:id')
  @ApiOperation({ summary: 'Détail d’une instance, ses étapes et ses décisions' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: InstanceCircuitDetailDto })
  @ApiResponse({ status: 404, description: 'Instance introuvable ou non lisible' })
  detail(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<InstanceCircuitDetailDto> {
    return this.circuits.detail(id, user);
  }

  @Post('instances/:id/decisions')
  @ApiOperation({ summary: 'Décider l’étape en cours (responsable de l’étape), puis passer à la suivante' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: DeciderEtapeDto })
  @ApiResponse({ status: 201, type: InstanceCircuitDetailDto })
  @ApiResponse({ status: 400, description: 'Décision incompatible avec l’étape ou commentaire manquant' })
  @ApiResponse({ status: 403, description: 'Pas responsable de l’étape, ou décision sur sa propre demande' })
  @ApiResponse({ status: 409, description: 'Circuit clos ou modifié entre-temps' })
  decider(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DeciderEtapeDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<InstanceCircuitDetailDto> {
    return this.circuits.decider(id, dto, user);
  }

  @Post('instances/:id/annulation')
  @HttpCode(200)
  @ApiOperation({ summary: 'Annuler une instance en cours (compte qui l’a lancée, motif obligatoire)' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: AnnulerInstanceCircuitDto })
  @ApiResponse({ status: 200, type: InstanceCircuitDto })
  @ApiResponse({ status: 403, description: 'Pas à l’origine de l’instance' })
  @ApiResponse({ status: 409, description: 'Circuit clos ou modifié entre-temps' })
  annuler(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AnnulerInstanceCircuitDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<InstanceCircuitDto> {
    return this.circuits.annuler(id, dto, user);
  }
}
