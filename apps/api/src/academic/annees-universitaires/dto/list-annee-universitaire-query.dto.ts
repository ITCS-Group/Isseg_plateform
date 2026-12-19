import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional } from 'class-validator';
import { PaginationDto } from '../../../common/dto/pagination.dto';

export class ListAnneeUniversitaireQueryDto extends PaginationDto {
  @ApiPropertyOptional({ example: true, description: 'Filtrer sur l\'année active ou les années inactives' })
  @IsOptional()
  // Lecture de la valeur brute de la requête : la conversion implicite
  // transformerait la chaîne "false" en `true`.
  @Transform(({ obj, key }) => {
    const brut: unknown = (obj as Record<string, unknown>)[key];
    if (brut === 'true' || brut === true) return true;
    if (brut === 'false' || brut === false) return false;
    return brut;
  })
  @IsBoolean()
  estActive?: boolean;
}
