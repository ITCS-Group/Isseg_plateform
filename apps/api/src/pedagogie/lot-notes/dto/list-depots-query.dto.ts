import { ApiPropertyOptional } from '@nestjs/swagger';
import { SessionNotes } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsEnum, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { PaginationDto } from '../../../common/dto/pagination.dto';

export class ListDepotsQueryDto extends PaginationDto {
  @ApiPropertyOptional({ format: 'uuid', description: 'Filtrer par UUID d’année universitaire' })
  @IsOptional()
  @IsUUID('4')
  anneeId?: string;

  @ApiPropertyOptional({ enum: SessionNotes, description: 'Filtrer par session' })
  @IsOptional()
  @IsEnum(SessionNotes)
  session?: SessionNotes;

  @ApiPropertyOptional({
    description:
      'Recherche dans le code et le titre du cours, le code et le libellé de la classe, et le ' +
      'libellé de l’année universitaire',
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  q?: string;
}
