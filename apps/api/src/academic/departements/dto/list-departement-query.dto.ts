import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { PaginationDto } from '../../../common/dto/pagination.dto';

export class ListDepartementQueryDto extends PaginationDto {
  @ApiPropertyOptional({ description: 'Recherche partielle sur le code ou le nom' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;
}
