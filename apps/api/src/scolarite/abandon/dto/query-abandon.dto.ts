import { ApiPropertyOptional } from '@nestjs/swagger';
import { StatutAbandon } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsEnum, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { PaginationDto } from '../../../common/dto/pagination.dto';

export class QueryAbandonDto extends PaginationDto {
  @ApiPropertyOptional({ enum: StatutAbandon, description: 'Filtrer par statut' })
  @IsOptional()
  @IsEnum(StatutAbandon)
  statut?: StatutAbandon;

  @ApiPropertyOptional({ format: 'uuid', description: 'Filtrer par UUID d\'étudiant' })
  @IsOptional()
  @IsUUID()
  etudiantId?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Filtrer par UUID d\'année universitaire' })
  @IsOptional()
  @IsUUID()
  anneeId?: string;

  @ApiPropertyOptional({ description: 'Recherche dans le matricule, le nom et le prénom' })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  q?: string;
}
