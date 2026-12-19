import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { PaginationDto } from '../../../common/dto/pagination.dto';

export class ListClasseQueryDto extends PaginationDto {
  @ApiPropertyOptional({ format: 'uuid', description: 'Filtrer par filière' })
  @IsOptional()
  @IsUUID('4')
  filiereId?: string;

  @ApiPropertyOptional({ example: 'L3', description: 'Filtrer par niveau (correspondance exacte)' })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  niveau?: string;

  @ApiPropertyOptional({ description: 'Recherche partielle sur le code ou le libellé' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;
}
