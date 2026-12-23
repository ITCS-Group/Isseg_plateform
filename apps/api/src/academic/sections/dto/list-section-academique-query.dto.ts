import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { booleenDeRequete } from '../../../common/dto/booleen-de-requete';
import { PaginationDto } from '../../../common/dto/pagination.dto';

export class ListSectionAcademiqueQueryDto extends PaginationDto {
  @ApiPropertyOptional({ description: 'Recherche partielle sur le code ou le libellé' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Filtrer par département' })
  @IsOptional()
  @IsUUID('4')
  departementId?: string;

  @ApiPropertyOptional({
    example: true,
    description: 'Filtrer sur les sections en fonctionnement ou seulement prévues (toutes si absent)',
  })
  @IsOptional()
  @Transform(booleenDeRequete)
  @IsBoolean()
  operationnelle?: boolean;

  @ApiPropertyOptional({
    example: true,
    description: 'Filtrer sur les sections actives ou désactivées (toutes si absent)',
  })
  @IsOptional()
  @Transform(booleenDeRequete)
  @IsBoolean()
  actif?: boolean;
}
