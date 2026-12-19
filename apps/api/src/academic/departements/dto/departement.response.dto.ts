import { ApiProperty } from '@nestjs/swagger';
import { PaginationMetaDto } from '../../../common/dto/pagination.dto';

export class DepartementResponseDto {
  @ApiProperty({ example: '550e8400-e29b-41d4-a716-446655440000' })
  id: string;

  @ApiProperty({ example: 'SEDU' })
  code: string;

  @ApiProperty({ example: 'Sciences de l\'Éducation' })
  nom: string;

  @ApiProperty({ example: 'Département des sciences de l\'éducation' })
  description: string;

  @ApiProperty({ format: 'uuid', nullable: true, type: String })
  directeurId: string | null;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty()
  updatedAt: Date;
}

export class PaginatedDepartementResponseDto {
  @ApiProperty({ type: [DepartementResponseDto] })
  data: DepartementResponseDto[];

  @ApiProperty({ type: PaginationMetaDto })
  meta: PaginationMetaDto;
}
