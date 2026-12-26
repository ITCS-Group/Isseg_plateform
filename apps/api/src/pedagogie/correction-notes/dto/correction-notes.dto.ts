import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { StatutCorrectionNotes } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { PaginationDto } from '../../../common/dto/pagination.dto';
import { NOTE_MAX, NOTE_MIN } from '../../bareme';

/** Longueur maximale d'un motif (demande ou refus). */
export const MOTIF_CORRECTION_MAX = 2000;
/** Nombre maximal de notes visées par une même demande. */
export const LIGNES_CORRECTION_MAX = 200;

const nettoyer = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class LigneDemandeCorrectionDto {
  @ApiProperty({ format: 'uuid', description: 'Note à corriger (elle doit relever du lot)' })
  @IsUUID('4')
  noteEtudiantId: string;

  @ApiProperty({ minimum: NOTE_MIN, maximum: NOTE_MAX, description: 'Valeur rectifiée proposée, sur 20', example: 13.5 })
  @Type(() => Number)
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(NOTE_MIN)
  @Max(NOTE_MAX)
  nouvelleValeur: number;
}

export class DemanderCorrectionNotesDto {
  @ApiProperty({ format: 'uuid', description: 'Lot publié dont relèvent les notes' })
  @IsUUID('4')
  lotId: string;

  @ApiProperty({ maxLength: MOTIF_CORRECTION_MAX, description: 'Motif de la demande (obligatoire)' })
  @Transform(nettoyer)
  @IsString()
  @IsNotEmpty({ message: 'Le motif de la demande de correction est obligatoire.' })
  @MaxLength(MOTIF_CORRECTION_MAX)
  motif: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Réclamation à l’origine de la demande (N-05) : déclarée fondée, sur le même lot, et citée par ' +
      'aucune autre demande en attente. L’approbation la fait passer à CORRIGEE.',
  })
  @IsOptional()
  @IsUUID()
  reclamationId?: string;

  @ApiProperty({ type: [LigneDemandeCorrectionDto], minItems: 1, maxItems: LIGNES_CORRECTION_MAX })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(LIGNES_CORRECTION_MAX)
  @ValidateNested({ each: true })
  @Type(() => LigneDemandeCorrectionDto)
  lignes: LigneDemandeCorrectionDto[];
}

/** Décisions possibles sur une demande en attente. */
export const DECISIONS_CORRECTION = [StatutCorrectionNotes.APPROUVEE, StatutCorrectionNotes.REFUSEE] as const;
export type DecisionCorrection = (typeof DECISIONS_CORRECTION)[number];

export class DeciderCorrectionNotesDto {
  @ApiProperty({
    enum: DECISIONS_CORRECTION,
    description: 'APPROUVEE : la version rectificative est appliquée. REFUSEE : aucune note ne change.',
  })
  @IsIn(DECISIONS_CORRECTION)
  decision: DecisionCorrection;

  @ApiPropertyOptional({ maxLength: MOTIF_CORRECTION_MAX, description: 'Motif, obligatoire pour un refus' })
  @Transform(nettoyer)
  @ValidateIf(
    (dto: DeciderCorrectionNotesDto) =>
      dto.decision !== StatutCorrectionNotes.APPROUVEE || dto.motif !== undefined,
  )
  @IsString()
  @IsNotEmpty({ message: 'Un motif est obligatoire pour un refus.' })
  @MaxLength(MOTIF_CORRECTION_MAX)
  motif?: string;

  @ApiProperty({ minimum: 1, description: 'Version de la demande lue par l’appelant (verrou optimiste)' })
  @IsInt()
  @Min(1)
  version: number;
}

export class ListCorrectionsLotQueryDto extends PaginationDto {
  @ApiProperty({ format: 'uuid', description: 'Lot dont on consulte l’historique des corrections' })
  @IsUUID('4')
  lotId: string;
}
