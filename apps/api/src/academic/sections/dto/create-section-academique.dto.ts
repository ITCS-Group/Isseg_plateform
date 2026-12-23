import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';

/**
 * Création d'une section académique. Le chef de section se désigne ensuite
 * par `PUT /sections/:id/chef-section`, qui vérifie la fiche du personnel.
 */
export class CreateSectionAcademiqueDto {
  @ApiProperty({
    example: 'SEC-TEST-01',
    description: 'Code unique de la section, en MAJUSCULES (lettres, chiffres, tirets)',
  })
  @IsString()
  @Matches(/^[A-Z0-9][A-Z0-9_-]*$/, {
    message: 'Le code doit être en MAJUSCULES (lettres, chiffres, « - » ou « _ »)',
  })
  @MaxLength(30)
  code: string;

  @ApiProperty({ example: 'Section de test' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  libelle: string;

  @ApiProperty({ format: 'uuid', description: 'UUID du département de rattachement' })
  @IsUUID('4')
  departementId: string;

  @ApiPropertyOptional({
    default: true,
    description: '`false` pour une section prévue mais pas encore en fonctionnement',
  })
  @IsOptional()
  @IsBoolean()
  operationnelle?: boolean;
}
