import { ApiProperty } from '@nestjs/swagger';
import { StatutInscriptionCoursSupportIT } from '@prisma/client';
import { PaginationMetaDto } from '../../../common/dto/pagination.dto';
import { AttestationInscriptionDto } from '../../attestations/attestation.types';

export class InscriptionCoursSupportITResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  participantId: string;

  @ApiProperty()
  participantNom: string;

  @ApiProperty()
  participantPrenom: string;

  @ApiProperty({ format: 'uuid' })
  coursId: string;

  @ApiProperty()
  coursTitre: string;

  @ApiProperty({ enum: StatutInscriptionCoursSupportIT })
  statut: StatutInscriptionCoursSupportIT;

  @ApiProperty()
  progression: number;

  @ApiProperty({ nullable: true, type: Boolean, description: 'Résultat de l’évaluation ; null avant elle' })
  reussite: boolean | null;

  @ApiProperty({
    nullable: true,
    type: AttestationInscriptionDto,
    description: 'Dernière attestation demandée ; null s’il n’y en a aucune',
  })
  attestation: AttestationInscriptionDto | null;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty()
  updatedAt: Date;
}

export class PaginatedInscriptionCoursSupportITResponseDto {
  @ApiProperty({ type: [InscriptionCoursSupportITResponseDto] })
  data: InscriptionCoursSupportITResponseDto[];

  @ApiProperty({ type: PaginationMetaDto })
  meta: PaginationMetaDto;
}
