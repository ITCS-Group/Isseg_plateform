import { ApiProperty } from '@nestjs/swagger';
import { PaginationMetaDto } from '../../../common/dto/pagination.dto';

/** Ligne de la liste des étudiants : identité et identifiants seulement. */
export class EtudiantListItemDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: 'Diallo' })
  nom: string;

  @ApiProperty({ example: 'Fatoumata' })
  prenom: string;

  @ApiProperty({
    example: 'ISSEG-2026-0001',
    nullable: true,
    description: 'Matricule ISSEG, attribué lors du passage du premier dossier à INSCRIT',
  })
  matricule: string | null;

  @ApiProperty({ example: 'INE-EXEMPLE-0001', nullable: true })
  ine: string | null;
}

/** Fiche d'un étudiant (détail, création, modification). */
export class EtudiantResponseDto extends EtudiantListItemDto {
  @ApiProperty({ format: 'uuid', description: 'UUID du compte utilisateur associé' })
  utilisateurId: string;

  @ApiProperty({ example: 'f.diallo@etudiant.isseg.edu' })
  email: string;

  @ApiProperty({
    example: false,
    description: 'Compte de connexion actif. Faux à la création : l\'activation est une étape distincte.',
  })
  compteActif: boolean;

  @ApiProperty({ example: '2005-03-14T00:00:00.000Z' })
  dateNaissance: Date;

  @ApiProperty({ example: '+224 620 00 00 00', nullable: true })
  telephone: string | null;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty()
  updatedAt: Date;
}

export class PaginatedEtudiantResponseDto {
  @ApiProperty({ type: [EtudiantListItemDto] })
  data: EtudiantListItemDto[];

  @ApiProperty({ type: PaginationMetaDto })
  meta: PaginationMetaDto;
}
