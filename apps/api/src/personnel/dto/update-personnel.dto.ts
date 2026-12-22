import { ApiPropertyOptional } from '@nestjs/swagger';
import { StatutEmploi } from '@prisma/client';
import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import {
  FORMAT_MATRICULE_PERSONNEL,
  MESSAGE_FORMAT_MATRICULE_PERSONNEL,
} from './create-personnel.dto';

/**
 * Mise à jour partielle d'une fiche du personnel, désactivation comprise
 * (`actif: false`) : il n'existe pas de suppression physique.
 *
 * Le compte rattaché (`utilisateurId`) ne se modifie pas, et `salaire` n'est
 * pas accepté : la whitelist globale les refuse.
 *
 * Les colonnes non nulles en base sont validées dès qu'elles sont présentes
 * (`ValidateIf(v !== undefined)`) : un `null` explicite est refusé en 400.
 * Seul `departementId` accepte `null`, pour détacher la fiche du département.
 */
export class UpdatePersonnelDto {
  @ApiPropertyOptional({ example: 'PERS-2026-001' })
  @ValidateIf((_, v) => v !== undefined)
  @IsString()
  @Matches(FORMAT_MATRICULE_PERSONNEL, { message: MESSAGE_FORMAT_MATRICULE_PERSONNEL })
  @MaxLength(30)
  matricule?: string;

  @ApiPropertyOptional({ example: 'Chef de service' })
  @ValidateIf((_, v) => v !== undefined)
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  poste?: string;

  @ApiPropertyOptional({ enum: StatutEmploi })
  @ValidateIf((_, v) => v !== undefined)
  @IsEnum(StatutEmploi)
  statutEmploi?: StatutEmploi;

  @ApiPropertyOptional({ example: '2020-09-01', description: 'Date d\'embauche (ISO 8601)' })
  @ValidateIf((_, v) => v !== undefined)
  @IsDateString()
  dateEmbauche?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    nullable: true,
    description: 'UUID du département ; `null` pour détacher la fiche de tout département',
  })
  @IsOptional()
  @IsUUID()
  departementId?: string | null;

  @ApiPropertyOptional({
    example: false,
    description: '`false` pour désactiver la fiche (aucune suppression physique), `true` pour la réactiver',
  })
  @ValidateIf((_, v) => v !== undefined)
  @IsBoolean()
  actif?: boolean;
}
