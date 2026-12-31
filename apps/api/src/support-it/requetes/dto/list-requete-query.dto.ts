import { ApiPropertyOptional } from '@nestjs/swagger';
import { StatutRequete } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsBoolean, IsEnum, IsOptional } from 'class-validator';
import { PaginationDto } from '../../../common/dto/pagination.dto';

export class ListRequeteQueryDto extends PaginationDto {
  @ApiPropertyOptional({ enum: StatutRequete })
  @IsOptional()
  @IsEnum(StatutRequete)
  statut?: StatutRequete;

  @ApiPropertyOptional({
    description:
      'true : seulement les requêtes déposées par l’appelant, quel que soit le sous-service. ' +
      'Absent ou false : le périmètre habituel de son rôle.',
  })
  @IsOptional()
  // La conversion implicite lit « false » comme true : on relit la valeur brute.
  @Transform(({ obj }) =>
    obj.mesRequetes === 'true' ? true : obj.mesRequetes === 'false' ? false : obj.mesRequetes,
  )
  @IsBoolean()
  mesRequetes?: boolean;
}
