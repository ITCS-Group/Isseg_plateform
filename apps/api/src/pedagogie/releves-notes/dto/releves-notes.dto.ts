import { ApiProperty } from '@nestjs/swagger';
import { StatutDocumentGenere } from '@prisma/client';
import { IsUUID } from 'class-validator';
import { PaginationDto, PaginationMetaDto } from '../../../common/dto/pagination.dto';

export class DemanderMonReleveDto {
  @ApiProperty({ format: 'uuid', description: 'Année universitaire du relevé' })
  @IsUUID('4')
  anneeId: string;
}

export class DemanderReleveDto extends DemanderMonReleveDto {
  @ApiProperty({ format: 'uuid', description: 'Étudiant' })
  @IsUUID('4')
  etudiantId: string;
}

export class ListRelevesEtudiantQueryDto extends PaginationDto {
  @ApiProperty({ format: 'uuid', description: 'Étudiant' })
  @IsUUID('4')
  etudiantId: string;
}

export class ReleveNotesResponseDto {
  @ApiProperty({ format: 'uuid', description: 'Document (lecture : GET /documents/:id)' })
  documentId: string;
  @ApiProperty({ example: 'RN-2027-00042' }) numero: string;
  @ApiProperty({ enum: StatutDocumentGenere }) statut: StatutDocumentGenere;
  @ApiProperty({ format: 'uuid' }) anneeId: string;
  @ApiProperty() anneeLibelle: string;
  @ApiProperty() classeLibelle: string;
  @ApiProperty() demandeLe: Date;
  @ApiProperty({ nullable: true, type: Date }) genereLe: Date | null;
  @ApiProperty({
    nullable: true,
    type: String,
    format: 'uuid',
    description: 'PDF archivé, une fois généré (GET /fichiers/:id/contenu)',
  })
  fichierId: string | null;
  @ApiProperty({
    nullable: true,
    type: Date,
    description: 'Relevé révoqué (ex. remplacé après une correction) : il ne fait plus foi',
  })
  revoqueLe: Date | null;
}

export class DemandeReleveResponseDto extends ReleveNotesResponseDto {
  @ApiProperty({
    description:
      'Faux si un relevé de résultats identiques existait déjà : il est renvoyé, sans nouveau numéro',
  })
  nouveau: boolean;

  @ApiProperty({
    nullable: true,
    type: String,
    description:
      'Numéro du relevé précédent (résultats différents, ex. après une correction) que celui-ci remplace',
  })
  remplace: string | null;
}

export class PaginatedRelevesNotesResponseDto {
  @ApiProperty({ type: [ReleveNotesResponseDto] }) data: ReleveNotesResponseDto[];
  @ApiProperty({ type: PaginationMetaDto }) meta: PaginationMetaDto;
}
