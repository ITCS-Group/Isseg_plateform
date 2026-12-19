import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsDateString, IsNotEmpty, IsString, MaxLength, ValidateIf } from 'class-validator';

/**
 * Mise à jour partielle d'une année universitaire. `estActive` n'y figure
 * volontairement pas (la whitelist globale le refuse) : l'activation passe par
 * la route dédiée. Un `null` explicite est refusé (colonnes non nulles).
 */
export class UpdateAnneeUniversitaireDto {
  @ApiPropertyOptional({ example: '2026-2027' })
  @ValidateIf((_, v) => v !== undefined)
  @IsString()
  @IsNotEmpty()
  @MaxLength(20)
  libelle?: string;

  @ApiPropertyOptional({ example: '2026-10-01', description: 'Date de début (ISO 8601)' })
  @ValidateIf((_, v) => v !== undefined)
  @IsDateString()
  dateDebut?: string;

  @ApiPropertyOptional({ example: '2027-07-31', description: 'Date de fin (ISO 8601)' })
  @ValidateIf((_, v) => v !== undefined)
  @IsDateString()
  dateFin?: string;
}
