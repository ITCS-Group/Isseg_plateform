import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsNotEmpty, IsOptional, IsString, IsUUID, Matches, MaxLength, ValidateIf } from 'class-validator';

/**
 * Mise à jour partielle d'un département.
 *
 * Les colonnes non nulles en base sont validées dès qu'elles sont présentes
 * (`ValidateIf(v !== undefined)`) : un `null` explicite est refusé en 400 au
 * lieu d'échouer plus loin dans Prisma. Seul `directeurId` accepte `null`,
 * pour retirer le directeur.
 */
export class UpdateDepartementDto {
  @ApiPropertyOptional({ example: 'SEDU' })
  @ValidateIf((_, v) => v !== undefined)
  @IsString()
  @Matches(/^[A-Z0-9][A-Z0-9_-]*$/, {
    message: 'Le code doit être en MAJUSCULES (lettres, chiffres, « - » ou « _ »)',
  })
  @MaxLength(20)
  code?: string;

  @ApiPropertyOptional({ example: 'Sciences de l\'Éducation' })
  @ValidateIf((_, v) => v !== undefined)
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  nom?: string;

  @ApiPropertyOptional({ example: 'Département des sciences de l\'éducation' })
  @ValidateIf((_, v) => v !== undefined)
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  description?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    nullable: true,
    description: 'UUID du Personnel directeur ; `null` pour retirer le directeur',
  })
  @IsOptional()
  @IsUUID('4')
  directeurId?: string | null;
}
