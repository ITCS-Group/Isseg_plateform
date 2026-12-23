import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsNotEmpty, IsOptional, IsString, IsUUID, Matches, MaxLength, ValidateIf } from 'class-validator';

/**
 * Mise à jour partielle d'une filière. `code` et `nom` (non nuls en base)
 * refusent un `null` explicite ; `description`, `departementId` et `sectionId`
 * acceptent `null` pour vider le champ ou détacher la filière de son
 * département ou de sa section.
 */
export class UpdateFiliereDto {
  @ApiPropertyOptional({ example: 'SEDU-LIC' })
  @ValidateIf((_, v) => v !== undefined)
  @IsString()
  @Matches(/^[A-Z0-9][A-Z0-9_-]*$/, {
    message: 'Le code doit être en MAJUSCULES (lettres, chiffres, « - » ou « _ »)',
  })
  @MaxLength(30)
  code?: string;

  @ApiPropertyOptional({ example: 'Licence en Sciences de l\'Éducation' })
  @ValidateIf((_, v) => v !== undefined)
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  nom?: string;

  @ApiPropertyOptional({ nullable: true, description: '`null` pour vider la description' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string | null;

  @ApiPropertyOptional({
    format: 'uuid',
    nullable: true,
    description: 'UUID du département ; `null` pour détacher la filière',
  })
  @IsOptional()
  @IsUUID('4')
  departementId?: string | null;

  @ApiPropertyOptional({
    format: 'uuid',
    nullable: true,
    description:
      'UUID de la section académique (même département que la filière) ; `null` pour ' +
      'détacher la filière de sa section',
  })
  @IsOptional()
  @IsUUID('4')
  sectionId?: string | null;
}
