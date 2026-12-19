import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

/**
 * Création d'un dossier d'inscription à l'état BROUILLON.
 *
 * Les pièces fournies restent une liste de libellés libres, comme dans le
 * modèle existant : la liste officielle des pièces requises n'est pas encore
 * paramétrée (REGLES_IMPLEMENTATION § 10.4, point 3).
 */
export class CreateDossierInscriptionDto {
  @ApiProperty({ format: 'uuid', description: "UUID de l'étudiant" })
  @IsUUID('4')
  etudiantId: string;

  @ApiProperty({ format: 'uuid', description: "UUID de l'année universitaire" })
  @IsUUID('4')
  anneeId: string;

  @ApiProperty({ format: 'uuid', description: 'UUID de la classe demandée' })
  @IsUUID('4')
  classeId: string;

  @ApiPropertyOptional({
    type: [String],
    example: ['Acte de naissance', 'Relevé du baccalauréat'],
    description: 'Libellés des pièces déjà fournies (liste vide par défaut)',
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    Array.isArray(value)
      ? value.map((v: unknown) => (typeof v === 'string' ? v.trim() : v))
      : value,
  )
  @IsArray()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  @MaxLength(200, { each: true })
  documentsFournis?: string[];
}
