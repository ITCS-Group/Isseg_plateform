import { ApiPropertyOptional } from '@nestjs/swagger';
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
  ValidateIf,
} from 'class-validator';
import {
  CAPACITE_MAX_LOCAL,
  FORMAT_CODE_LOCAL,
  MESSAGE_FORMAT_CODE_LOCAL,
} from './create-local.dto';

/**
 * Mise à jour partielle d'un local, désactivation comprise (`actif: false`) :
 * il n'existe pas de suppression physique, pour ne jamais casser l'historique
 * des interventions rattachées au local.
 *
 * Les colonnes non nulles en base sont validées dès qu'elles sont présentes
 * (`ValidateIf(v !== undefined)`) : un `null` explicite est refusé en 400 au
 * lieu d'échouer plus loin dans Prisma. Seule `capacite` accepte `null`, pour
 * effacer une capacité devenue sans objet.
 */
export class UpdateLocalDto {
  @ApiPropertyOptional({ example: 'B1-S101' })
  @ValidateIf((_, v) => v !== undefined)
  @IsString()
  @Matches(FORMAT_CODE_LOCAL, { message: MESSAGE_FORMAT_CODE_LOCAL })
  @MaxLength(30)
  code?: string;

  @ApiPropertyOptional({ example: 'Bâtiment B1' })
  @ValidateIf((_, v) => v !== undefined)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  batiment?: string;

  @ApiPropertyOptional({ example: 'Salle 101' })
  @ValidateIf((_, v) => v !== undefined)
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  libelle?: string;

  @ApiPropertyOptional({ enum: TypeLocal })
  @ValidateIf((_, v) => v !== undefined)
  @IsEnum(TypeLocal)
  type?: TypeLocal;

  @ApiPropertyOptional({
    example: 60,
    minimum: 0,
    maximum: CAPACITE_MAX_LOCAL,
    nullable: true,
    description: 'Nombre de places ; `null` pour effacer la capacité',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(CAPACITE_MAX_LOCAL)
  capacite?: number | null;

  @ApiPropertyOptional({ example: true, description: 'Local en travaux' })
  @ValidateIf((_, v) => v !== undefined)
  @IsBoolean()
  enChantier?: boolean;

  @ApiPropertyOptional({
    example: false,
    description: '`false` pour désactiver le local (aucune suppression physique), `true` pour le réactiver',
  })
  @ValidateIf((_, v) => v !== undefined)
  @IsBoolean()
  actif?: boolean;
}
