import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ModeArrondi, RegleRattrapage, TraitementNoteManquante } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { PaginationDto, PaginationMetaDto } from '../../../common/dto/pagination.dto';

/** Borne haute de sécurité des poids et seuils (aucune échelle de notes n'est imposée). */
const VALEUR_MAX = 999;
const DECIMALES = { maxDecimalPlaces: 3 };

export class MentionDto {
  @ApiProperty({ example: 'Assez bien' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  libelle: string;

  @ApiProperty({ description: 'Moyenne générale minimale de la mention', example: 12 })
  @IsNumber(DECIMALES)
  @Min(0)
  @Max(VALEUR_MAX)
  seuil: number;
}

/**
 * Paramètres de calcul d'une filière pour une année (N-07), saisis par la DGA
 * Études. Toutes les valeurs sont obligatoires : aucune n'a de défaut sourcé
 * (décision D-03).
 */
export class ParametresCalculDto {
  @ApiProperty({ description: 'Poids des contrôles continus (0 : exclus du calcul)', example: 1 })
  @IsNumber(DECIMALES)
  @Min(0)
  @Max(VALEUR_MAX)
  poidsCC: number;

  @ApiProperty({ description: 'Poids des travaux pratiques (0 : exclus du calcul)', example: 0 })
  @IsNumber(DECIMALES)
  @Min(0)
  @Max(VALEUR_MAX)
  poidsTP: number;

  @ApiProperty({ description: 'Poids des examens (0 : exclus du calcul)', example: 2 })
  @IsNumber(DECIMALES)
  @Min(0)
  @Max(VALEUR_MAX)
  poidsExamen: number;

  @ApiProperty({ minimum: 0, maximum: 3, description: 'Décimales des moyennes arrondies', example: 2 })
  @IsInt()
  @Min(0)
  @Max(3)
  decimalesArrondi: number;

  @ApiProperty({ enum: ModeArrondi })
  @IsEnum(ModeArrondi)
  modeArrondi: ModeArrondi;

  @ApiProperty({ description: 'Moyenne minimale de validation d’un cours', example: 10 })
  @IsNumber(DECIMALES)
  @Min(0)
  @Max(VALEUR_MAX)
  seuilValidationCours: number;

  @ApiProperty({ enum: RegleRattrapage, description: 'Prise en compte du rattrapage pour une dette' })
  @IsEnum(RegleRattrapage)
  regleRattrapage: RegleRattrapage;

  @ApiProperty({ enum: TraitementNoteManquante })
  @IsEnum(TraitementNoteManquante)
  noteManquante: TraitementNoteManquante;

  @ApiProperty({ type: [MentionDto], description: 'Mentions (éventuellement aucune)' })
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => MentionDto)
  mentions: MentionDto[];

  @ApiPropertyOptional({
    minimum: 1,
    description: 'Version lue des paramètres : obligatoire pour remplacer des paramètres existants',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  version?: number;
}

export class ListParametresCalculQueryDto extends PaginationDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  filiereId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID('4')
  anneeId?: string;
}

export class MaquetteCoursDto {
  @ApiProperty({ description: 'Coefficient du cours dans la moyenne générale (> 0)', example: 2 })
  @IsNumber(DECIMALES)
  @Min(0.001)
  @Max(VALEUR_MAX)
  coefficient: number;

  @ApiProperty({ description: 'Crédits acquis à la validation du cours', example: 6 })
  @IsInt()
  @Min(0)
  @Max(VALEUR_MAX)
  credits: number;
}

export class ListMaquettesQueryDto extends PaginationDto {
  @ApiProperty({ format: 'uuid', description: 'Classe dont on liste les cours' })
  @IsUUID('4')
  classeId: string;
}

// ── Réponses ─────────────────────────────────────────────────────────────────

export class MentionResponseDto {
  @ApiProperty() libelle: string;
  @ApiProperty() seuil: number;
}

export class ParametresCalculResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'uuid' }) filiereId: string;
  @ApiProperty() filiereCode: string;
  @ApiProperty({ format: 'uuid' }) anneeId: string;
  @ApiProperty() anneeLibelle: string;
  @ApiProperty() poidsCC: number;
  @ApiProperty() poidsTP: number;
  @ApiProperty() poidsExamen: number;
  @ApiProperty() decimalesArrondi: number;
  @ApiProperty({ enum: ModeArrondi }) modeArrondi: ModeArrondi;
  @ApiProperty() seuilValidationCours: number;
  @ApiProperty({ enum: RegleRattrapage }) regleRattrapage: RegleRattrapage;
  @ApiProperty({ enum: TraitementNoteManquante }) noteManquante: TraitementNoteManquante;
  @ApiProperty({ type: [MentionResponseDto] }) mentions: MentionResponseDto[];
  @ApiProperty() version: number;
  @ApiProperty() updatedAt: Date;
}

export class PaginatedParametresCalculResponseDto {
  @ApiProperty({ type: [ParametresCalculResponseDto] }) data: ParametresCalculResponseDto[];
  @ApiProperty({ type: PaginationMetaDto }) meta: PaginationMetaDto;
}

export class MaquetteCoursResponseDto {
  @ApiProperty({ format: 'uuid' }) coursClasseId: string;
  @ApiProperty() codeCours: string;
  @ApiProperty() titre: string;
  @ApiProperty({ nullable: true, type: Number, description: 'Nul tant que la maquette n’est pas saisie' })
  coefficient: number | null;
  @ApiProperty({ nullable: true, type: Number }) credits: number | null;
}

export class PaginatedMaquettesResponseDto {
  @ApiProperty({ type: [MaquetteCoursResponseDto] }) data: MaquetteCoursResponseDto[];
  @ApiProperty({ type: PaginationMetaDto }) meta: PaginationMetaDto;
}
