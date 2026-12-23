import { ApiPropertyOptional } from '@nestjs/swagger';
import { ReponsePresentationNotes } from '@prisma/client';
import { IsEnum, IsOptional } from 'class-validator';
import { PaginationDto } from '../../../common/dto/pagination.dto';

export class ListPresentationQueryDto extends PaginationDto {
  @ApiPropertyOptional({
    enum: ReponsePresentationNotes,
    description: 'Filtrer les réponses des étudiants (ex. CONTESTE pour les contestations)',
  })
  @IsOptional()
  @IsEnum(ReponsePresentationNotes)
  reponse?: ReponsePresentationNotes;
}
