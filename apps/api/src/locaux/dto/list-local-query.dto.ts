import { ApiPropertyOptional } from '@nestjs/swagger';
import { TypeLocal } from '@prisma/client';
import { Transform, TransformFnParams } from 'class-transformer';
import { IsBoolean, IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import { PaginationDto } from '../../common/dto/pagination.dto';

/**
 * Lecture d'un booléen de chaîne de requête sur la valeur brute : la
 * conversion implicite du `ValidationPipe` transformerait la chaîne "false"
 * en `true`. Toute autre valeur est laissée telle quelle et refusée ensuite
 * par `@IsBoolean()`.
 */
function booleenDeRequete({ obj, key }: TransformFnParams): unknown {
  const brut: unknown = (obj as Record<string, unknown>)[key];
  if (brut === 'true' || brut === true) return true;
  if (brut === 'false' || brut === false) return false;
  return brut;
}

export class ListLocalQueryDto extends PaginationDto {
  @ApiPropertyOptional({ description: 'Recherche partielle sur le code, le libellé ou le bâtiment' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;

  @ApiPropertyOptional({
    example: 'Bâtiment B1',
    description: 'Filtrer par bâtiment (correspondance exacte, sans tenir compte de la casse)',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  batiment?: string;

  @ApiPropertyOptional({ enum: TypeLocal, description: 'Filtrer par type de local' })
  @IsOptional()
  @IsEnum(TypeLocal)
  type?: TypeLocal;

  @ApiPropertyOptional({
    example: true,
    description: 'Filtrer sur les locaux actifs ou désactivés (tous si absent)',
  })
  @IsOptional()
  @Transform(booleenDeRequete)
  @IsBoolean()
  actif?: boolean;

  @ApiPropertyOptional({
    example: false,
    description: 'Filtrer sur les locaux en travaux ou disponibles (tous si absent)',
  })
  @IsOptional()
  @Transform(booleenDeRequete)
  @IsBoolean()
  enChantier?: boolean;
}
