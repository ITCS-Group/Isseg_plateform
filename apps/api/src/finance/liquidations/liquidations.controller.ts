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
import { JournaliserConsultations } from '../../common/audit/journaliser-consultations.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import {
  AnnulerMandatDto,
  CreerLiquidationDto,
  LiquidationDetailDto,
  LiquidationResponseDto,
  ListLiquidationsQueryDto,
  PaginatedLiquidationsResponseDto,
  PayerMandatDto,
  VersionMandatDto,
} from './dto/liquidations.dto';
import { CreationLiquidationGuard, LectureLiquidationGuard, SuiviMandatGuard } from './liquidations.guards';
import { LiquidationsService } from './liquidations.service';

/**
 * Liquidation et mandats (chantier F-04) : bon de liquidation établi depuis
 * un engagement pris en charge, mandat suivi par l'agence comptable. Rôles
 * configurables (`LIQUIDATION_ROLES_*`) : gardes dédiées, `@Roles()` vide.
 */
@ApiTags('Finance — Liquidations et mandats')
@ApiBearerAuth('JWT')
@Roles()
@ApiResponse({ status: 403, description: 'Rôle non autorisé ou séparation des tâches' })
@JournaliserConsultations('LiquidationDepense')
@Controller({ path: 'liquidations-depense', version: '1' })
export class LiquidationsController {
  constructor(private readonly liquidations: LiquidationsService) {}

  @Post()
  @UseGuards(CreationLiquidationGuard)
  @ApiOperation({ summary: 'Établir un bon de liquidation (numéroté) et son mandat en préparation' })
  @ApiBody({ type: CreerLiquidationDto })
  @ApiResponse({ status: 201, type: LiquidationResponseDto })
  @ApiResponse({
    status: 409,
    description:
      'Engagement non pris en charge, registre LIQUIDATIONS absent, ou clé d’idempotence d’un autre compte',
  })
  @ApiResponse({ status: 422, description: 'Engagement inconnu ou montant supérieur au reste à liquider' })
  creer(
    @Body() dto: CreerLiquidationDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<LiquidationResponseDto> {
    return this.liquidations.creer(dto, user);
  }

  @Get()
  @UseGuards(LectureLiquidationGuard)
  @ApiOperation({ summary: 'Liquidations et mandats (filtres, à traiter, recherche, paginé)' })
  @ApiResponse({ status: 200, type: PaginatedLiquidationsResponseDto })
  lister(
    @Query() query: ListLiquidationsQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<PaginatedLiquidationsResponseDto> {
    return this.liquidations.lister(query, user);
  }

  @Get(':id')
  @UseGuards(LectureLiquidationGuard)
  @ApiOperation({ summary: 'Détail : mandat, historique, situation de l’engagement' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: LiquidationDetailDto })
  @ApiResponse({ status: 404, description: 'Liquidation introuvable' })
  detail(@Param('id', ParseUUIDPipe) id: string): Promise<LiquidationDetailDto> {
    return this.liquidations.detail(id);
  }

  @Post(':id/mandat/pret-a-payer')
  @HttpCode(200)
  @UseGuards(SuiviMandatGuard)
  @ApiOperation({ summary: 'Mandat prêt à payer (depuis EN_PREPARATION)' })
  @ApiParam({ name: 'id', format: 'uuid', description: 'Identifiant de la liquidation' })
  @ApiBody({ type: VersionMandatDto })
  @ApiResponse({ status: 200, type: LiquidationResponseDto })
  @ApiResponse({ status: 409, description: 'Statut du mandat ou version périmée' })
  marquerPretAPayer(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: VersionMandatDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<LiquidationResponseDto> {
    return this.liquidations.marquerPretAPayer(id, dto, user);
  }

  @Post(':id/mandat/paiement')
  @HttpCode(200)
  @UseGuards(SuiviMandatGuard)
  @ApiOperation({
    summary: 'Enregistrer le paiement (depuis PRET_A_PAYER) : opération unique, jamais rejouée',
  })
  @ApiParam({ name: 'id', format: 'uuid', description: 'Identifiant de la liquidation' })
  @ApiBody({ type: PayerMandatDto })
  @ApiResponse({ status: 200, type: LiquidationResponseDto })
  @ApiResponse({ status: 409, description: 'Statut du mandat ou version périmée (requête rejouée)' })
  payer(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: PayerMandatDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<LiquidationResponseDto> {
    return this.liquidations.payer(id, dto, user);
  }

  @Post(':id/mandat/annulation')
  @HttpCode(200)
  @UseGuards(SuiviMandatGuard)
  @ApiOperation({
    summary: 'Annuler le mandat non payé (motif obligatoire) : le montant redevient liquidable',
  })
  @ApiParam({ name: 'id', format: 'uuid', description: 'Identifiant de la liquidation' })
  @ApiBody({ type: AnnulerMandatDto })
  @ApiResponse({ status: 200, type: LiquidationResponseDto })
  @ApiResponse({ status: 409, description: 'Mandat payé ou déjà annulé, ou version périmée' })
  annuler(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AnnulerMandatDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<LiquidationResponseDto> {
    return this.liquidations.annuler(id, dto, user);
  }
}
