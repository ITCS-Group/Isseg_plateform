import { ApiProperty } from '@nestjs/swagger';
import { PaginationMetaDto } from '../../../common/dto/pagination.dto';

export class ClasseFiliereDto {
  @ApiProperty({ example: 'SEDU-LIC' })
  code: string;

  @ApiProperty({ example: 'Licence en Sciences de l\'Éducation' })
  nom: string;
}

export class ClasseResponseDto {
  @ApiProperty({ example: '550e8400-e29b-41d4-a716-446655440000' })
  id: string;

  @ApiProperty({ example: 'SEDU-L3-A' })
  codeClasse: string;

  @ApiProperty({ example: 'Licence 3 - Section A' })
  libelle: string;

  @ApiProperty({ example: 'L3' })
  niveau: string;

  @ApiProperty({ format: 'uuid' })
  filiereId: string;

  @ApiProperty({ type: ClasseFiliereDto })
  filiere: ClasseFiliereDto;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty()
  updatedAt: Date;
}

export class PaginatedClasseResponseDto {
  @ApiProperty({ type: [ClasseResponseDto] })
  data: ClasseResponseDto[];

  @ApiProperty({ type: PaginationMetaDto })
  meta: PaginationMetaDto;
}
