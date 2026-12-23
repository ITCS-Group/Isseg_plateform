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
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import {
  AnnulerPreuvePaiementDto,
  ConstatPreuvePaiementResponseDto,
  ConstaterPreuvePaiementDto,
  ListPreuvesPaiementQueryDto,
  PaginatedPreuvesPaiementResponseDto,
  PreuvePaiementResponseDto,
} from './dto/preuves-paiement.dto';
import { PreuvesPaiementService } from './preuves-paiement.service';

/**
 * Preuves de paiement Parcoursup d'un dossier d'inscription (chantier S-01b).
 * Saisie et annulation : Scolarité seule (c'est elle qui vérifie le reçu) ;
 * lecture : Scolarité et administration.
 */
@ApiTags('Inscriptions')
@ApiBearerAuth('JWT')
@Roles('SCOLARITE', 'ADMIN')
@ApiParam({ name: 'dossierId', format: 'uuid' })
@ApiResponse({ status: 404, description: 'Dossier (ou preuve) introuvable' })
@Controller({ path: 'dossiers-inscription/:dossierId/preuves-paiement', version: '1' })
export class PreuvesPaiementController {
  constructor(private readonly service: PreuvesPaiementService) {}

  @Post()
  @Roles('SCOLARITE')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Constater le reçu Parcoursup du dossier',
    description:
      'Dossier EN_TRAITEMENT ou INSCRIT. Idempotent : le même reçu déjà constaté sur ce dossier ' +
      'est renvoyé avec `nouveau: false`.',
  })
  @ApiResponse({ status: 200, type: ConstatPreuvePaiementResponseDto })
  @ApiResponse({
    status: 409,
    description: 'Reçu déjà constaté ailleurs, ou preuve déjà en vigueur sur le dossier',
  })
  @ApiResponse({ status: 422, description: 'État du dossier ou date de paiement non recevable' })
  constater(
    @Param('dossierId', ParseUUIDPipe) dossierId: string,
    @Body() dto: ConstaterPreuvePaiementDto,
    @CurrentUser('id') actorId: string,
  ): Promise<ConstatPreuvePaiementResponseDto> {
    return this.service.constater(dossierId, dto, actorId);
  }

  @Get()
  @ApiOperation({
    summary: 'Preuves de paiement du dossier, en vigueur et annulées (consultation journalisée)',
  })
  @ApiResponse({ status: 200, type: PaginatedPreuvesPaiementResponseDto })
  lister(
    @Param('dossierId', ParseUUIDPipe) dossierId: string,
    @Query() query: ListPreuvesPaiementQueryDto,
    @CurrentUser('id') actorId: string,
  ): Promise<PaginatedPreuvesPaiementResponseDto> {
    return this.service.lister(dossierId, query, actorId);
  }

  @Post(':preuveId/annulation')
  @Roles('SCOLARITE')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Annuler une preuve de paiement (motif obligatoire)' })
  @ApiParam({ name: 'preuveId', format: 'uuid' })
  @ApiResponse({ status: 200, type: PreuvePaiementResponseDto })
  @ApiResponse({ status: 409, description: 'Preuve déjà annulée' })
  annuler(
    @Param('dossierId', ParseUUIDPipe) dossierId: string,
    @Param('preuveId', ParseUUIDPipe) preuveId: string,
    @Body() dto: AnnulerPreuvePaiementDto,
    @CurrentUser('id') actorId: string,
  ): Promise<PreuvePaiementResponseDto> {
    return this.service.annuler(dossierId, preuveId, dto, actorId);
  }
}
