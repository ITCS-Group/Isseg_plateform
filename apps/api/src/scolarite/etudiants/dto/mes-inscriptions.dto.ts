import { ApiProperty } from '@nestjs/swagger';
import { PaginationMetaDto } from '../../../common/dto/pagination.dto';

/** Inscription de l'étudiant connecté : de quoi choisir une année dans ses démarches. */
export class MonInscriptionDto {
  @ApiProperty({ format: 'uuid', description: 'Année universitaire (`anneeId` des demandes de l’étudiant)' })
  anneeId: string;

  @ApiProperty({ example: '2026-2027' })
  anneeLibelle: string;

  @ApiProperty({ example: 'Licence 3 A' })
  classeLibelle: string;

  @ApiProperty({ example: 'L3' })
  niveau: string;

  @ApiProperty()
  filiereNom: string;
}

export class PaginatedMesInscriptionsDto {
  @ApiProperty({ type: [MonInscriptionDto], description: 'Années les plus récentes d’abord' })
  data: MonInscriptionDto[];

  @ApiProperty({ type: PaginationMetaDto })
  meta: PaginationMetaDto;
}
