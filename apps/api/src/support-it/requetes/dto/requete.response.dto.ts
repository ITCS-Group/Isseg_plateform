import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { NatureRequete, SousServiceIT, StatutRequete } from '@prisma/client';
import { PaginationMetaDto } from '../../../common/dto/pagination.dto';

/** Personne nommée au suivi d'une requête : ni adresse ni rôle. */
export class PersonneRequeteDto {
  @ApiProperty()
  nom: string;

  @ApiProperty()
  prenom: string;
}

export class TechnicienRequeteDto extends PersonneRequeteDto {
  @ApiProperty({ format: 'uuid' })
  id: string;
}

export class TechnicienDisponibleDto extends TechnicienRequeteDto {
  @ApiProperty({ description: 'Requêtes en cours qui lui sont confiées' })
  requetesEnCours: number;
}

export class PaginatedTechnicienDisponibleDto {
  @ApiProperty({ type: [TechnicienDisponibleDto] })
  data: TechnicienDisponibleDto[];

  @ApiProperty({ type: PaginationMetaDto })
  meta: PaginationMetaDto;
}

export class RequeteResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  demandeurId: string;

  @ApiProperty()
  demandeurNom: string;

  @ApiProperty()
  demandeurPrenom: string;

  @ApiProperty({ enum: NatureRequete })
  nature: NatureRequete;

  @ApiProperty({ enum: SousServiceIT })
  sousServiceCible: SousServiceIT;

  @ApiProperty()
  description: string;

  @ApiProperty({ enum: StatutRequete })
  statut: StatutRequete;

  @ApiProperty()
  dateOuverture: Date;

  @ApiPropertyOptional({ nullable: true })
  dateCloture: Date | null;

  @ApiProperty({
    type: PersonneRequeteDto,
    nullable: true,
    description: 'Nul pour une requête ouverte, ou prise en charge avant cet enregistrement',
  })
  priseEnChargePar: PersonneRequeteDto | null;

  @ApiProperty({ type: Date, nullable: true })
  priseEnChargeLe: Date | null;

  @ApiProperty({
    type: TechnicienRequeteDto,
    nullable: true,
    description: 'Technicien à qui la requête est confiée ; nul tant que personne n’est désigné',
  })
  technicien: TechnicienRequeteDto | null;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty()
  updatedAt: Date;
}

export class PaginatedRequeteResponseDto {
  @ApiProperty({ type: [RequeteResponseDto] })
  data: RequeteResponseDto[];

  @ApiProperty({ type: PaginationMetaDto })
  meta: PaginationMetaDto;
}
