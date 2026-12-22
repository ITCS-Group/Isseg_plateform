import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { TypeLocal } from '@prisma/client';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

/** Format du code d'un local : MAJUSCULES, chiffres, « - », « _ » ou « . ». */
export const FORMAT_CODE_LOCAL = /^[A-Z0-9][A-Z0-9_.-]*$/;
export const MESSAGE_FORMAT_CODE_LOCAL =
  'Le code doit être en MAJUSCULES (lettres, chiffres, « - », « _ » ou « . »)';

/** Capacité maximale acceptée : garde-fou contre une saisie aberrante. */
export const CAPACITE_MAX_LOCAL = 10_000;

/**
 * Création d'un local. Un local est toujours créé actif : `actif` n'est pas
 * accepté ici (la whitelist globale le refuse) ; la désactivation passe par
 * `PATCH /locaux/:id`.
 */
export class CreateLocalDto {
  @ApiProperty({
    example: 'B1-S101',
    description: 'Code unique du local (code de salle), en MAJUSCULES',
  })
  @IsString()
  @Matches(FORMAT_CODE_LOCAL, { message: MESSAGE_FORMAT_CODE_LOCAL })
  @MaxLength(30)
  code: string;

  @ApiProperty({ example: 'Bâtiment B1', description: 'Bâtiment qui abrite le local' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  batiment: string;

  @ApiProperty({ example: 'Salle 101' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  libelle: string;

  @ApiProperty({ enum: TypeLocal, example: TypeLocal.SALLE_COURS })
  @IsEnum(TypeLocal)
  type: TypeLocal;

  @ApiPropertyOptional({
    example: 60,
    minimum: 0,
    maximum: CAPACITE_MAX_LOCAL,
    description: 'Nombre de places ; à omettre quand il est sans objet ou inconnu',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(CAPACITE_MAX_LOCAL)
  capacite?: number;

  @ApiPropertyOptional({
    example: false,
    default: false,
    description: 'Local en travaux, donc temporairement indisponible',
  })
  @IsOptional()
  @IsBoolean()
  enChantier?: boolean;
}
