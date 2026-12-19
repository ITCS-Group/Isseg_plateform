import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { PaginationDto } from '../../../common/dto/pagination.dto';
import { TrimString } from './etudiant.transforms';

export class ListEtudiantQueryDto extends PaginationDto {
  @ApiPropertyOptional({
    example: 'diallo',
    description:
      'Recherche partielle, insensible à la casse, sur le nom, le prénom, le matricule ISSEG ou l\'INE',
  })
  @IsOptional()
  @TrimString()
  @IsString()
  @MaxLength(100)
  q?: string;
}
