import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MaxLength, ValidateIf } from 'class-validator';
import { INE_MAX_LENGTH, TrimString } from './etudiant.transforms';

/**
 * Modification partielle d'un étudiant : téléphone et INE seulement.
 *
 * - champ absent : inchangé ;
 * - `null` explicite : la valeur est effacée (les deux colonnes sont
 *   facultatives en base) ;
 * - chaîne : nettoyée des espaces de début et de fin, puis validée.
 *
 * L'identité (nom, prénom, e-mail) relève du compte utilisateur et la date de
 * naissance d'une correction d'état civil : hors périmètre de cette route.
 */
export class UpdateEtudiantDto {
  @ApiPropertyOptional({
    example: '+224 620 00 00 00',
    nullable: true,
    description: '`null` pour effacer le numéro',
  })
  @TrimString()
  @ValidateIf((_, v) => v !== undefined && v !== null)
  @IsString()
  @IsNotEmpty()
  @MaxLength(30)
  telephone?: string | null;

  @ApiPropertyOptional({
    example: 'INE-EXEMPLE-0001',
    nullable: true,
    maxLength: INE_MAX_LENGTH,
    description:
      "Identifiant National Étudiant (Parcoursup). `null` pour l'effacer. Toute modification " +
      "est journalisée avec l'ancienne et la nouvelle valeur.",
  })
  @TrimString()
  @ValidateIf((_, v) => v !== undefined && v !== null)
  @IsString()
  @IsNotEmpty({ message: "L'INE ne peut pas être vide" })
  @MaxLength(INE_MAX_LENGTH)
  ine?: string | null;
}
