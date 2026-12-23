import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { PaginationMetaDto } from '../../common/dto/pagination.dto';

/** Mêmes formes que les contraintes CHECK de la migration B-06. */
export const FORME_CODE_REGISTRE = /^[A-Z][A-Z0-9_]{1,39}$/;
export const FORME_PREFIXE_REGISTRE = /^[A-Z0-9][A-Z0-9-]{0,19}$/;

export class CreerRegistreDto {
  @ApiProperty({ example: 'RELEVE_NOTES', description: 'Code stable, utilisé par les modules métier' })
  @IsString()
  @Matches(FORME_CODE_REGISTRE, {
    message: 'code : majuscules, chiffres et _, commençant par une lettre (2 à 40 caractères)',
  })
  code: string;

  @ApiProperty({ example: 'Relevés de notes', description: 'Type de pièce, affiché à la vérification' })
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  libelle: string;

  @ApiProperty({ example: 'RN', description: 'Préfixe du numéro (non modifiable ensuite)' })
  @IsString()
  @Matches(FORME_PREFIXE_REGISTRE, {
    message: 'prefixe : majuscules, chiffres et -, 1 à 20 caractères',
  })
  prefixe: string;

  @ApiPropertyOptional({
    minimum: 3,
    maximum: 9,
    default: 5,
    description: 'Chiffres de la séquence, complétée par des zéros (non modifiable ensuite)',
  })
  @IsOptional()
  @IsInt()
  @Min(3)
  @Max(9)
  chiffres?: number;
}

/**
 * Seuls le libellé et l'activité se modifient : changer le préfixe ou le
 * nombre de chiffres d'un registre déjà utilisé rendrait sa suite incohérente.
 */
export class ModifierRegistreDto {
  @ApiPropertyOptional({ example: 'Relevés de notes' })
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  libelle?: string;

  @ApiPropertyOptional({ description: 'Un registre inactif refuse toute nouvelle attribution' })
  @IsOptional()
  @IsBoolean()
  actif?: boolean;
}

export class RegistreResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ example: 'RELEVE_NOTES' }) code: string;
  @ApiProperty({ example: 'Relevés de notes' }) libelle: string;
  @ApiProperty({ example: 'RN' }) prefixe: string;
  @ApiProperty({ example: 5 }) chiffres: number;
  @ApiProperty() actif: boolean;
  @ApiProperty() createdAt: Date;
  @ApiProperty() updatedAt: Date;
}

export class PaginatedRegistreResponseDto {
  @ApiProperty({ type: [RegistreResponseDto] })
  data: RegistreResponseDto[];

  @ApiProperty({ type: PaginationMetaDto })
  meta: PaginationMetaDto;
}
