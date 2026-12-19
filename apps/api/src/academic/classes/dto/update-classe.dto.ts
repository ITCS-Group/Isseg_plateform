import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsNotEmpty, IsString, IsUUID, Matches, MaxLength, ValidateIf } from 'class-validator';

/**
 * Mise à jour partielle d'une classe. Toutes les colonnes sont non nulles en
 * base : un champ présent est toujours validé, un `null` explicite est refusé.
 */
export class UpdateClasseDto {
  @ApiPropertyOptional({ example: 'SEDU-L3-A' })
  @ValidateIf((_, v) => v !== undefined)
  @IsString()
  @Matches(/^[A-Z0-9][A-Z0-9_-]*$/, {
    message: 'Le code doit être en MAJUSCULES (lettres, chiffres, « - » ou « _ »)',
  })
  @MaxLength(30)
  codeClasse?: string;

  @ApiPropertyOptional({ example: 'Licence 3 - Section A' })
  @ValidateIf((_, v) => v !== undefined)
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  libelle?: string;

  @ApiPropertyOptional({ example: 'L3' })
  @ValidateIf((_, v) => v !== undefined)
  @IsString()
  @IsNotEmpty()
  @MaxLength(20)
  niveau?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'UUID de la nouvelle filière' })
  @ValidateIf((_, v) => v !== undefined)
  @IsUUID('4')
  filiereId?: string;
}
