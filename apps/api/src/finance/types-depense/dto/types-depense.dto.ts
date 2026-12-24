import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { PaginationDto, PaginationMetaDto } from '../../../common/dto/pagination.dto';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const majuscules = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toUpperCase() : value;
/** Booléen de requête : « true » / « false » uniquement. */
const booleenRequete =
  (cle: string) =>
  ({ obj }: { obj: Record<string, unknown> }) =>
    obj[cle] === 'true' ? true : obj[cle] === 'false' ? false : obj[cle];

/** Code stable d'un type ou d'une pièce : majuscules, chiffres et « _ ». */
export const FORME_CODE = /^[A-Z][A-Z0-9_]{0,49}$/;
const MESSAGE_CODE = 'code : majuscules, chiffres et « _ », 50 caractères au plus, commençant par une lettre';

/** Champ facultatif qui ne s'efface pas : `null` est refusé. */
const siFourni = ValidateIf((_objet: object, valeur: unknown) => valeur !== undefined);
/** Champ facultatif qui accepte `null` pour effacer la valeur. */
const siRenseigne = ValidateIf((_objet: object, valeur: unknown) => valeur !== undefined && valeur !== null);

export class CreerTypeDepenseDto {
  @ApiProperty({ example: 'FOURNITURES', description: 'Code stable, immuable' })
  @Transform(majuscules)
  @IsString()
  @Matches(FORME_CODE, { message: MESSAGE_CODE })
  code: string;

  @ApiProperty({ maxLength: 200, example: 'Achat de fournitures' })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  libelle: string;

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  description?: string;

  @ApiPropertyOptional({ minimum: 0, maximum: 9999, default: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(9999)
  ordre?: number;
}

/** Code immuable ; un type qui ne sert plus est désactivé (`actif: false`). */
export class ModifierTypeDepenseDto {
  @ApiPropertyOptional({ maxLength: 200 })
  @siFourni
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  libelle?: string;

  @ApiPropertyOptional({ maxLength: 1000, nullable: true })
  @siRenseigne
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  description?: string | null;

  @ApiPropertyOptional({ minimum: 0, maximum: 9999 })
  @siFourni
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(9999)
  ordre?: number;

  @ApiPropertyOptional()
  @siFourni
  @IsBoolean()
  actif?: boolean;
}

export class CreerPieceExigeeDto {
  @ApiProperty({ example: 'FACTURE_PROFORMA', description: 'Code stable dans le type, immuable' })
  @Transform(majuscules)
  @IsString()
  @Matches(FORME_CODE, { message: MESSAGE_CODE })
  code: string;

  @ApiProperty({ maxLength: 200, example: 'Facture proforma' })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  libelle: string;

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  description?: string;

  @ApiPropertyOptional({ default: true, description: 'Bloque la transmission tant qu’elle manque' })
  @IsOptional()
  @IsBoolean()
  obligatoire?: boolean;

  @ApiPropertyOptional({ minimum: 0, maximum: 9999, default: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(9999)
  ordre?: number;
}

export class ModifierPieceExigeeDto {
  @ApiPropertyOptional({ maxLength: 200 })
  @siFourni
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  libelle?: string;

  @ApiPropertyOptional({ maxLength: 1000, nullable: true })
  @siRenseigne
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  description?: string | null;

  @ApiPropertyOptional()
  @siFourni
  @IsBoolean()
  obligatoire?: boolean;

  @ApiPropertyOptional({ minimum: 0, maximum: 9999 })
  @siFourni
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(9999)
  ordre?: number;

  @ApiPropertyOptional()
  @siFourni
  @IsBoolean()
  actif?: boolean;
}

export class ListTypesDepenseQueryDto extends PaginationDto {
  @ApiPropertyOptional({ description: 'Seulement les types actifs (true) ou désactivés (false)' })
  @IsOptional()
  @Transform(booleenRequete('actif'))
  @IsBoolean()
  actif?: boolean;

  @ApiPropertyOptional({ maxLength: 100, description: 'Recherche dans le code et le libellé' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  q?: string;
}

export class PieceExigeeResponseDto {
  @ApiProperty() id: string;
  @ApiProperty() typeDepenseId: string;
  @ApiProperty() code: string;
  @ApiProperty() libelle: string;
  @ApiProperty({ nullable: true, type: String }) description: string | null;
  @ApiProperty() obligatoire: boolean;
  @ApiProperty() ordre: number;
  @ApiProperty() actif: boolean;
}

export class TypeDepenseResponseDto {
  @ApiProperty() id: string;
  @ApiProperty() code: string;
  @ApiProperty() libelle: string;
  @ApiProperty({ nullable: true, type: String }) description: string | null;
  @ApiProperty() ordre: number;
  @ApiProperty() actif: boolean;
  @ApiProperty({ type: [PieceExigeeResponseDto], description: 'Pièces exigées, désactivées comprises' })
  piecesExigees: PieceExigeeResponseDto[];
}

export class PaginatedTypesDepenseResponseDto {
  @ApiProperty({ type: [TypeDepenseResponseDto] }) data: TypeDepenseResponseDto[];
  @ApiProperty({ type: PaginationMetaDto }) meta: PaginationMetaDto;
}
