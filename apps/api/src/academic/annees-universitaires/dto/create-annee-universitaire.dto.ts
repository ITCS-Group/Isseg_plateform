import { ApiProperty } from '@nestjs/swagger';
import { IsDateString, IsNotEmpty, IsString, MaxLength } from 'class-validator';

/**
 * Création d'une année universitaire. L'année est toujours créée inactive :
 * l'activation passe exclusivement par `POST /annees-universitaires/:id/activer`,
 * seule route qui garantit l'unicité de l'année active.
 */
export class CreateAnneeUniversitaireDto {
  @ApiProperty({ example: '2026-2027', description: 'Libellé unique de l\'année' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(20)
  libelle: string;

  @ApiProperty({ example: '2026-10-01', description: 'Date de début (ISO 8601)' })
  @IsDateString()
  dateDebut: string;

  @ApiProperty({
    example: '2027-07-31',
    description: 'Date de fin (ISO 8601), strictement postérieure à la date de début',
  })
  @IsDateString()
  dateFin: string;
}
