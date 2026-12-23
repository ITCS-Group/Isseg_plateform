import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { PaginationDto, PaginationMetaDto } from '../../../common/dto/pagination.dto';

/**
 * Référence d'un reçu Parcoursup normalisée : espaces retirés, majuscules.
 * HYPOTHÈSE : le format réel des références n'est pas connu ; deux saisies
 * qui ne diffèrent que par la casse ou les espaces désignent le même reçu.
 */
export function normaliserReference(valeur: unknown): unknown {
  return typeof valeur === 'string' ? valeur.replace(/\s+/g, '').toUpperCase() : valeur;
}

/** Plafond de montant (garde-fou de saisie, sans valeur réglementaire). */
export const MONTANT_MAX_GNF = 100_000_000;

export class ConstaterPreuvePaiementDto {
  @ApiProperty({
    example: 'PSG-2026-000123',
    description: 'Référence du reçu Parcoursup (espaces retirés, majuscules)',
  })
  @Transform(({ value }) => normaliserReference(value))
  @IsString()
  @MinLength(3)
  @MaxLength(100)
  @Matches(/^[A-Z0-9][A-Z0-9\-_/.]*$/, {
    message: 'La référence ne contient que des lettres, chiffres et les signes - _ / .',
  })
  referenceRecu: string;

  @ApiProperty({ example: '2026-10-05', description: 'Date de paiement figurant sur le reçu (AAAA-MM-JJ)' })
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'La date de paiement doit être au format AAAA-MM-JJ' })
  @IsISO8601({ strict: true }, { message: 'Date de paiement invalide' })
  datePaiement: string;

  @ApiPropertyOptional({
    example: 250000,
    description: 'Montant en francs guinéens, s’il figure sur le reçu',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MONTANT_MAX_GNF)
  montant?: number;
}

export class AnnulerPreuvePaiementDto {
  @ApiProperty({ example: 'Référence mal saisie : le reçu porte PSG-2026-000132', minLength: 10 })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(10)
  @MaxLength(500)
  motif: string;
}

export class ListPreuvesPaiementQueryDto extends PaginationDto {}

export class PreuvePaiementResponseDto {
  @ApiProperty() id: string;
  @ApiProperty() dossierId: string;
  @ApiProperty() referenceRecu: string;
  @ApiProperty({ example: '2026-10-05' }) datePaiement: string;
  @ApiProperty({ nullable: true, type: Number }) montant: number | null;
  @ApiProperty() saisieLe: Date;
  @ApiProperty({ description: 'Preuve en vigueur (non annulée)' }) enVigueur: boolean;
  @ApiProperty({ nullable: true, type: Date }) annuleeLe: Date | null;
  @ApiProperty({ nullable: true, type: String }) motifAnnulation: string | null;
}

export class ConstatPreuvePaiementResponseDto extends PreuvePaiementResponseDto {
  @ApiProperty({ description: 'false : même reçu déjà constaté sur ce dossier, rien n’a été écrit' })
  nouveau: boolean;
}

export class PaginatedPreuvesPaiementResponseDto {
  @ApiProperty({ type: [PreuvePaiementResponseDto] }) data: PreuvePaiementResponseDto[];
  @ApiProperty({ type: PaginationMetaDto }) meta: PaginationMetaDto;
}
