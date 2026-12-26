import { ApiProperty } from '@nestjs/swagger';
import { PaginationMetaDto } from '../../../common/dto/pagination.dto';

/** Cours de l'étudiant connecté pour l'année universitaire active. */
export class MonCoursDto {
  @ApiProperty({ format: 'uuid', description: 'UUID du cours-classe' })
  id: string;

  @ApiProperty({ example: 'SEDU-L3-S1-101' })
  coursCode: string;

  @ApiProperty()
  coursTitre: string;

  @ApiProperty({ description: "Prénom et nom de l'enseignant du cours" })
  enseignant: string;

  @ApiProperty({ example: 'Licence 3 A' })
  classeLibelle: string;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Adresse du cours dans Moodle ; `null` si le cours n’y est pas disponible',
  })
  lienMoodle: string | null;
}

export class PaginatedMesCoursDto {
  @ApiProperty({ type: [MonCoursDto], description: 'Par ordre alphabétique des intitulés' })
  data: MonCoursDto[];

  @ApiProperty({ type: PaginationMetaDto })
  meta: PaginationMetaDto;
}
