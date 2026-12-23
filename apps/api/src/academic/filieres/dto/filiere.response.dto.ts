import { ApiProperty } from '@nestjs/swagger';
import { PaginationMetaDto } from '../../../common/dto/pagination.dto';

export class FiliereDepartementDto {
  @ApiProperty({ example: 'SEDU' })
  code: string;

  @ApiProperty({ example: 'Sciences de l\'Éducation' })
  nom: string;
}

export class FiliereSectionDto {
  @ApiProperty({ example: 'SEC-TEST-01' })
  code: string;

  @ApiProperty({ example: 'Section de test' })
  libelle: string;
}

export class FiliereResponseDto {
  @ApiProperty({ example: '550e8400-e29b-41d4-a716-446655440000' })
  id: string;

  @ApiProperty({ example: 'SEDU-LIC' })
  code: string;

  @ApiProperty({ example: 'Licence en Sciences de l\'Éducation' })
  nom: string;

  @ApiProperty({ nullable: true, type: String })
  description: string | null;

  @ApiProperty({ format: 'uuid', nullable: true, type: String })
  departementId: string | null;

  @ApiProperty({ type: FiliereDepartementDto, nullable: true })
  departement: FiliereDepartementDto | null;

  @ApiProperty({ format: 'uuid', nullable: true, type: String })
  sectionId: string | null;

  @ApiProperty({ type: FiliereSectionDto, nullable: true })
  section: FiliereSectionDto | null;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty()
  updatedAt: Date;
}

export class PaginatedFiliereResponseDto {
  @ApiProperty({ type: [FiliereResponseDto] })
  data: FiliereResponseDto[];

  @ApiProperty({ type: PaginationMetaDto })
  meta: PaginationMetaDto;
}
