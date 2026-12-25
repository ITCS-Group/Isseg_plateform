import { ApiProperty } from '@nestjs/swagger';
import { PaginationMetaDto } from '../../../common/dto/pagination.dto';

export class AnneeCoursClasseResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: '2026-2027' })
  libelle: string;

  @ApiProperty({ description: 'Année universitaire en cours' })
  estActive: boolean;
}

export class PaginatedAnneeCoursClasseResponseDto {
  @ApiProperty({ type: [AnneeCoursClasseResponseDto], description: 'De la plus récente à la plus ancienne' })
  data: AnneeCoursClasseResponseDto[];

  @ApiProperty({ type: PaginationMetaDto })
  meta: PaginationMetaDto;
}

export class NoteFeuilleResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  epreuveId: string;

  @ApiProperty({ example: 14.5 })
  noteBrute: number;
}

export class EtudiantFeuilleResponseDto {
  @ApiProperty({ format: 'uuid', description: 'Identifiant à utiliser pour saisir une note' })
  inscriptionId: string;

  @ApiProperty({ nullable: true, type: String, description: 'Matricule ISSEG' })
  matricule: string | null;

  @ApiProperty()
  nom: string;

  @ApiProperty()
  prenom: string;

  @ApiProperty({
    description: 'Faux si l’inscription n’est plus active : l’étudiant ne figure que pour ses notes déjà saisies',
  })
  estActive: boolean;

  @ApiProperty({ type: [NoteFeuilleResponseDto], description: 'Notes déjà saisies dans ce cours' })
  notes: NoteFeuilleResponseDto[];
}

export class PaginatedEtudiantFeuilleResponseDto {
  @ApiProperty({ type: [EtudiantFeuilleResponseDto], description: 'Par nom puis prénom' })
  data: EtudiantFeuilleResponseDto[];

  @ApiProperty({ type: PaginationMetaDto })
  meta: PaginationMetaDto;
}
