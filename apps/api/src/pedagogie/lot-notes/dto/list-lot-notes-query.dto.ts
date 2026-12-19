import { ApiPropertyOptional } from '@nestjs/swagger';
import { EtapeCircuitNotes, SessionNotes } from '@prisma/client';
import { IsEnum, IsOptional, IsUUID } from 'class-validator';
import { PaginationDto } from '../../../common/dto/pagination.dto';

export class ListLotNotesQueryDto extends PaginationDto {
  @ApiPropertyOptional({ enum: EtapeCircuitNotes, description: 'Filtrer par étape courante' })
  @IsOptional()
  @IsEnum(EtapeCircuitNotes)
  etape?: EtapeCircuitNotes;

  @ApiPropertyOptional({ format: 'uuid', description: 'Filtrer par UUID de CoursClasse' })
  @IsOptional()
  @IsUUID('4')
  coursClasseId?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Filtrer par UUID de Departement (département de la filière de la classe du lot)',
  })
  @IsOptional()
  @IsUUID('4')
  departementId?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Filtrer par UUID d’année universitaire' })
  @IsOptional()
  @IsUUID('4')
  anneeId?: string;

  @ApiPropertyOptional({ enum: SessionNotes, description: 'Filtrer par session' })
  @IsOptional()
  @IsEnum(SessionNotes)
  session?: SessionNotes;
}
