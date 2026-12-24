import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { TypeDossierInscription } from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

/**
 * Création d'un dossier d'inscription à l'état BROUILLON.
 *
 * `documentsFournis` reste une liste de libellés libres (historique) : les
 * pièces requises sont désormais constatées une à une sur le dossier
 * (`/dossiers-inscription/:id/pieces`, chantier S-03), selon `typeDossier`.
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
    enum: TypeDossierInscription,
    description:
      'Première inscription ou réinscription (pièces requises différentes). Par défaut : ' +
      'REINSCRIPTION si l’étudiant a déjà un matricule ISSEG, INSCRIPTION sinon',
  })
  @IsOptional()
  @IsEnum(TypeDossierInscription)
  typeDossier?: TypeDossierInscription;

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
