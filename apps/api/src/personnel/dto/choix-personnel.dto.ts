import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { PaginationDto, PaginationMetaDto } from '../../common/dto/pagination.dto';
import { DepartementResumeDto } from './personnel.response.dto';

export class ListComptesDisponiblesQueryDto extends PaginationDto {
  @ApiPropertyOptional({ description: 'Recherche partielle sur le nom, le prénom ou l’adresse e-mail' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;
}

/** Compte qui peut recevoir une fiche ; l'adresse e-mail distingue les homonymes. */
export class CompteDisponibleDto {
  @ApiProperty({ description: 'Valeur de `utilisateurId` à la création de la fiche' })
  id: string;

  @ApiProperty() nom: string;
  @ApiProperty() prenom: string;
  @ApiProperty() email: string;
}

export class PaginatedComptesDisponiblesResponseDto {
  @ApiProperty({ type: [CompteDisponibleDto] }) data: CompteDisponibleDto[];
  @ApiProperty({ type: PaginationMetaDto }) meta: PaginationMetaDto;
}

export class PaginatedDepartementsPersonnelResponseDto {
  @ApiProperty({ type: [DepartementResumeDto] }) data: DepartementResumeDto[];
  @ApiProperty({ type: PaginationMetaDto }) meta: PaginationMetaDto;
}
