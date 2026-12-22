import { ApiProperty } from '@nestjs/swagger';
import { StatutEmploi } from '@prisma/client';
import { PaginationMetaDto } from '../../common/dto/pagination.dto';

export class DepartementResumeDto {
  @ApiProperty({ example: '550e8400-e29b-41d4-a716-446655440000' })
  id: string;

  @ApiProperty({ example: 'Formation, Éducation et Administration de l\'Éducation' })
  nom: string;
}

/**
 * Fiche du personnel telle que renvoyée par l'API : le strict utile à un
 * écran de liste. Le salaire n'y figure jamais (donnée réservée à la paie).
 */
export class PersonnelResponseDto {
  @ApiProperty({ example: '550e8400-e29b-41d4-a716-446655440000' })
  id: string;

  @ApiProperty({ description: 'UUID du compte utilisateur rattaché' })
  utilisateurId: string;

  @ApiProperty({ example: 'Nom' })
  nom: string;

  @ApiProperty({ example: 'Prénom' })
  prenom: string;

  @ApiProperty({ example: 'PERS-2026-001' })
  matricule: string;

  @ApiProperty({ example: 'Enseignant-chercheur' })
  poste: string;

  @ApiProperty({ enum: StatutEmploi, example: StatutEmploi.FONCTIONNAIRE })
  statutEmploi: StatutEmploi;

  @ApiProperty({ type: DepartementResumeDto, nullable: true })
  departement: DepartementResumeDto | null;

  @ApiProperty()
  dateEmbauche: Date;

  @ApiProperty({ example: true })
  actif: boolean;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty()
  updatedAt: Date;
}

export class PaginatedPersonnelResponseDto {
  @ApiProperty({ type: [PersonnelResponseDto] })
  data: PersonnelResponseDto[];

  @ApiProperty({ type: PaginationMetaDto })
  meta: PaginationMetaDto;
}
