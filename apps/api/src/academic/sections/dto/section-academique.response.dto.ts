import { ApiProperty } from '@nestjs/swagger';
import { PaginationMetaDto } from '../../../common/dto/pagination.dto';

export class SectionDepartementDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: 'DEP-TEST' })
  code: string;

  @ApiProperty({ example: 'Département de test' })
  nom: string;
}

export class SectionChefDto {
  @ApiProperty({ format: 'uuid', description: 'UUID de la fiche du personnel' })
  id: string;

  @ApiProperty({ example: 'Nom' })
  nom: string;

  @ApiProperty({ example: 'Prénom' })
  prenom: string;
}

export class SectionAcademiqueResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: 'SEC-TEST-01' })
  code: string;

  @ApiProperty({ example: 'Section de test' })
  libelle: string;

  @ApiProperty({ type: SectionDepartementDto })
  departement: SectionDepartementDto;

  @ApiProperty({ description: 'Section en fonctionnement (`false` : seulement prévue)' })
  operationnelle: boolean;

  @ApiProperty({ type: SectionChefDto, nullable: true })
  chefSection: SectionChefDto | null;

  @ApiProperty({ description: '`false` : section désactivée' })
  actif: boolean;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty()
  updatedAt: Date;
}

export class PaginatedSectionAcademiqueResponseDto {
  @ApiProperty({ type: [SectionAcademiqueResponseDto] })
  data: SectionAcademiqueResponseDto[];

  @ApiProperty({ type: PaginationMetaDto })
  meta: PaginationMetaDto;
}
