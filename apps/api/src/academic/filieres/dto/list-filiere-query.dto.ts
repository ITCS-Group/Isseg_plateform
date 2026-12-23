import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { PaginationDto } from '../../../common/dto/pagination.dto';

export class ListFiliereQueryDto extends PaginationDto {
  @ApiPropertyOptional({ format: 'uuid', description: 'Filtrer par département' })
  @IsOptional()
  @IsUUID('4')
  departementId?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Filtrer par section académique' })
  @IsOptional()
  @IsUUID('4')
  sectionId?: string;

  @ApiPropertyOptional({ description: 'Recherche partielle sur le code ou le nom' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;
}
