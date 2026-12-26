import { ApiPropertyOptional } from '@nestjs/swagger';
import { StatutEmploi } from '@prisma/client';
import { Transform, TransformFnParams } from 'class-transformer';
import { IsBoolean, IsEnum, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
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

export class ListPersonnelQueryDto extends PaginationDto {
  @ApiPropertyOptional({
    description: 'Recherche partielle sur le nom, le prénom, le matricule ou le poste',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Filtrer par département de rattachement' })
  @IsOptional()
  @IsUUID()
  departementId?: string;

  @ApiPropertyOptional({ enum: StatutEmploi, description: 'Filtrer par statut d\'emploi' })
  @IsOptional()
  @IsEnum(StatutEmploi)
  statutEmploi?: StatutEmploi;

  @ApiPropertyOptional({
    example: true,
    description: 'Filtrer sur les fiches actives ou désactivées (toutes si absent)',
  })
  @IsOptional()
  @Transform(booleenDeRequete)
  @IsBoolean()
  actif?: boolean;

  @ApiPropertyOptional({
    example: true,
    description: 'Filtrer sur les personnes avec ou sans fiche d’enseignant (toutes si absent)',
  })
  @IsOptional()
  @Transform(booleenDeRequete)
  @IsBoolean()
  enseignant?: boolean;
}
