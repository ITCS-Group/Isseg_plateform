import { ApiProperty } from '@nestjs/swagger';
import { PaginationMetaDto } from '../../../common/dto/pagination.dto';

export class AnneeUniversitaireResponseDto {
  @ApiProperty({ example: '550e8400-e29b-41d4-a716-446655440000' })
  id: string;

  @ApiProperty({ example: '2026-2027' })
  libelle: string;

  @ApiProperty({ example: '2026-10-01T00:00:00.000Z' })
  dateDebut: Date;

  @ApiProperty({ example: '2027-07-31T00:00:00.000Z' })
  dateFin: Date;

  @ApiProperty({ example: false })
  estActive: boolean;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty()
  updatedAt: Date;
}

export class PaginatedAnneeUniversitaireResponseDto {
  @ApiProperty({ type: [AnneeUniversitaireResponseDto] })
  data: AnneeUniversitaireResponseDto[];

  @ApiProperty({ type: PaginationMetaDto })
  meta: PaginationMetaDto;
}
