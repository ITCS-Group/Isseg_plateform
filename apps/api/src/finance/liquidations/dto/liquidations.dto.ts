import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ActionMandat, StatutDocumentGenere, StatutMandat } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { PaginationDto, PaginationMetaDto } from '../../../common/dto/pagination.dto';
import { ActeurFinanceDto } from '../../common/acteur.dto';
import { FORME_MONTANT } from '../../engagements/dto/engagements.dto';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
/**
 * Garde la valeur reçue telle quelle : la conversion implicite du ValidationPipe
 * transformerait un nombre JSON (flottant) en chaîne, qui passerait alors le contrôle.
 */
const valeurBrute = ({ obj, key }: { obj: Record<string, unknown>; key: string }) => obj[key];
const MESSAGE_MONTANT = 'montant : nombre décimal positif en chaîne (ex. « 1500000 » ou « 1500000.50 »)';

export class CreerLiquidationDto {
  @ApiProperty({ format: 'uuid', description: 'Engagement pris en charge par l’agence comptable (F-02)' })
  @IsUUID()
  engagementId: string;

  @ApiProperty({
    example: '750000',
    description: 'Montant liquidé en GNF (chaîne décimale) ; cumul ≤ montant engagé',
  })
  @Transform(valeurBrute)
  @IsString()
  @Matches(FORME_MONTANT, { message: MESSAGE_MONTANT })
  montant: string;

  @ApiPropertyOptional({ maxLength: 1000, description: 'Service fait, facture, réserves…' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  observations?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Clé d’idempotence : renvoyer la même clé rejoue la création sans doublon',
  })
  @IsOptional()
  @IsUUID()
  cleIdempotence?: string;
}

export class VersionMandatDto {
  @ApiProperty({ minimum: 1, description: 'Version lue du mandat (verrou optimiste)' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  version: number;
}

export class PayerMandatDto extends VersionMandatDto {
  @ApiPropertyOptional({ maxLength: 100, description: 'Référence du règlement (chèque, virement…)' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  referencePaiement?: string;
}

export class AnnulerMandatDto extends VersionMandatDto {
  @ApiProperty({ maxLength: 1000 })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  motif: string;
}

export class ListLiquidationsQueryDto extends PaginationDto {
  @ApiPropertyOptional({ format: 'uuid', description: 'Liquidations d’un engagement' })
  @IsOptional()
  @IsUUID()
  engagementId?: string;

  @ApiPropertyOptional({ enum: StatutMandat })
  @IsOptional()
  @IsEnum(StatutMandat)
  statutMandat?: StatutMandat;

  @ApiPropertyOptional({ description: 'Seulement les mandats en attente d’une action de vos rôles' })
  @IsOptional()
  @Transform(({ obj }: { obj: Record<string, unknown> }) =>
    obj.aTraiter === 'true' ? true : obj.aTraiter === 'false' ? false : obj.aTraiter,
  )
  @IsBoolean()
  aTraiter?: boolean;

  @ApiPropertyOptional({
    maxLength: 100,
    description: 'Recherche dans le numéro de liquidation, le numéro et le bénéficiaire de l’engagement',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  q?: string;
}

export class MandatDto {
  @ApiProperty() id: string;
  @ApiProperty({ enum: StatutMandat }) statut: StatutMandat;
  @ApiProperty({ nullable: true, type: String }) referencePaiement: string | null;
  @ApiProperty({ nullable: true, type: Date }) datePaiement: Date | null;
  @ApiProperty({ nullable: true, type: String }) motifAnnulation: string | null;
  @ApiProperty() version: number;
  @ApiProperty() updatedAt: Date;
}

export class EngagementLiquideResumeDto {
  @ApiProperty() id: string;
  @ApiProperty({ nullable: true, type: String, example: 'ENG-2026-00012' }) numero: string | null;
  @ApiProperty() objet: string;
  @ApiProperty() beneficiaire: string;
}

export class LiquidationResponseDto {
  @ApiProperty() id: string;
  @ApiProperty({ example: 'LIQ-2026-00001' }) numero: string;
  @ApiProperty() engagementId: string;
  @ApiProperty({ type: EngagementLiquideResumeDto }) engagement: EngagementLiquideResumeDto;
  @ApiProperty({ example: '750000.00', description: 'Montant liquidé en GNF (chaîne décimale)' })
  montant: string;
  @ApiProperty({ nullable: true, type: String }) observations: string | null;
  @ApiProperty() createurId: string;
  @ApiProperty() createdAt: Date;
  @ApiProperty({ type: MandatDto }) mandat: MandatDto;
}

export class SituationEngagementDto {
  @ApiProperty({ example: '1500000.00', description: 'Montant engagé' }) montantEngage: string;
  @ApiProperty({ example: '750000.00', description: 'Cumul liquidé (mandats non annulés)' })
  montantLiquide: string;
  @ApiProperty({ example: '750000.00' }) resteALiquider: string;
}

export class HistoriqueMandatDto {
  @ApiProperty() id: string;
  @ApiProperty({ enum: ActionMandat }) action: ActionMandat;
  @ApiProperty({ enum: StatutMandat, nullable: true }) statutAvant: StatutMandat | null;
  @ApiProperty({ enum: StatutMandat }) statutApres: StatutMandat;
  @ApiProperty({ nullable: true, type: String }) motif: string | null;
  @ApiProperty({ nullable: true, type: Object }) details: unknown;
  @ApiProperty() acteurId: string;
  @ApiProperty({ type: ActeurFinanceDto }) acteur: ActeurFinanceDto;
  @ApiProperty() createdAt: Date;
}

export class BonLiquidationDto {
  @ApiProperty({ description: 'Document (GET /documents/:id)' }) id: string;
  @ApiProperty({ enum: StatutDocumentGenere }) statut: StatutDocumentGenere;
  @ApiProperty({
    nullable: true,
    type: String,
    description: 'PDF (GET /fichiers/:id/contenu), une fois généré',
  })
  fichierId: string | null;
  @ApiProperty({ nullable: true, type: Date }) genereLe: Date | null;
  @ApiProperty({ nullable: true, type: Date, description: 'Bon révoqué : mandat annulé' })
  revoqueLe: Date | null;
}

export class LiquidationDetailDto extends LiquidationResponseDto {
  @ApiProperty({ type: SituationEngagementDto }) situation: SituationEngagementDto;
  @ApiProperty({ type: [HistoriqueMandatDto] }) historique: HistoriqueMandatDto[];
  @ApiProperty({
    type: BonLiquidationDto,
    nullable: true,
    description: 'PDF du bon ; null pour une liquidation antérieure à F-04c',
  })
  bon: BonLiquidationDto | null;
}

export class PaginatedLiquidationsResponseDto {
  @ApiProperty({ type: [LiquidationResponseDto] }) data: LiquidationResponseDto[];
  @ApiProperty({ type: PaginationMetaDto }) meta: PaginationMetaDto;
}
