import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsNotEmpty,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';

/**
 * Mise à jour partielle d'une section académique, désactivation comprise
 * (`actif: false` ; il n'existe pas de suppression). Toutes les colonnes sont
 * non nulles en base : un `null` explicite est refusé en 400. Le chef de
 * section a ses propres routes (`/sections/:id/chef-section`).
 */
export class UpdateSectionAcademiqueDto {
  @ApiPropertyOptional({ example: 'SEC-TEST-01' })
  @ValidateIf((_, v) => v !== undefined)
  @IsString()
  @Matches(/^[A-Z0-9][A-Z0-9_-]*$/, {
    message: 'Le code doit être en MAJUSCULES (lettres, chiffres, « - » ou « _ »)',
  })
  @MaxLength(30)
  code?: string;

  @ApiPropertyOptional({ example: 'Section de test' })
  @ValidateIf((_, v) => v !== undefined)
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  libelle?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Nouveau département ; refusé si des filières sont rattachées à la section',
  })
  @ValidateIf((_, v) => v !== undefined)
  @IsUUID('4')
  departementId?: string;

  @ApiPropertyOptional({ description: 'Section en fonctionnement ou seulement prévue' })
  @ValidateIf((_, v) => v !== undefined)
  @IsBoolean()
  operationnelle?: boolean;

  @ApiPropertyOptional({ description: '`false` pour désactiver la section, `true` pour la réactiver' })
  @ValidateIf((_, v) => v !== undefined)
  @IsBoolean()
  actif?: boolean;
}
