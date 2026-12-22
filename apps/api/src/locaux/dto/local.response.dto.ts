import { ApiProperty } from '@nestjs/swagger';
import { TypeLocal } from '@prisma/client';
import { PaginationMetaDto } from '../../common/dto/pagination.dto';

export class LocalResponseDto {
  @ApiProperty({ example: '550e8400-e29b-41d4-a716-446655440000' })
  id: string;

  @ApiProperty({ example: 'B1-S101' })
  code: string;

  @ApiProperty({ example: 'Bâtiment B1' })
  batiment: string;

  @ApiProperty({ example: 'Salle 101' })
  libelle: string;

  @ApiProperty({ enum: TypeLocal, example: TypeLocal.SALLE_COURS })
  type: TypeLocal;

  @ApiProperty({ example: 60, nullable: true, type: Number })
  capacite: number | null;

  @ApiProperty({ example: false })
  enChantier: boolean;

  @ApiProperty({ example: true })
  actif: boolean;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty()
  updatedAt: Date;
}

export class PaginatedLocalResponseDto {
  @ApiProperty({ type: [LocalResponseDto] })
  data: LocalResponseDto[];

  @ApiProperty({ type: PaginationMetaDto })
  meta: PaginationMetaDto;
}
