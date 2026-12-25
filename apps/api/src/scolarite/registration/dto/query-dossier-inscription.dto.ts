import { ApiPropertyOptional } from '@nestjs/swagger';
import { StatutDossier, TypeDossierInscription } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsEnum, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { PaginationDto } from '../../../common/dto/pagination.dto';

export class QueryDossierInscriptionDto extends PaginationDto {
  @ApiPropertyOptional({ enum: StatutDossier })
  @IsOptional()
  @IsEnum(StatutDossier)
  statut?: StatutDossier;

  @ApiPropertyOptional({ enum: TypeDossierInscription })
  @IsOptional()
  @IsEnum(TypeDossierInscription)
  typeDossier?: TypeDossierInscription;

  @ApiPropertyOptional({
    format: 'uuid',
    description: "Année universitaire ; par défaut, l'année active",
  })
  @IsOptional()
  @IsUUID()
  anneeId?: string;

  @ApiPropertyOptional({
    example: 'diallo fatou',
    description:
      'Recherche partielle, insensible à la casse : chaque mot doit figurer dans le nom, le prénom, ' +
      "le matricule ISSEG ou l'INE",
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(100)
  q?: string;
}
