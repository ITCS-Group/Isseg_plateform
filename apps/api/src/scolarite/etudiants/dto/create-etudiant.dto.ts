import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEmail,
  IsISO8601,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import { INE_MAX_LENGTH, TrimString } from './etudiant.transforms';

/**
 * Création d'un étudiant par la Scolarité.
 *
 * Le matricule ISSEG n'est PAS saisi : il est attribué par le workflow
 * d'inscription lors du passage du dossier à INSCRIT. Aucun mot de passe n'est
 * demandé : le compte est créé inactif, avec un mot de passe aléatoire jamais
 * communiqué.
 */
export class CreateEtudiantDto {
  @ApiProperty({ example: 'Diallo' })
  @TrimString()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  nom: string;

  @ApiProperty({ example: 'Fatoumata' })
  @TrimString()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  prenom: string;

  @ApiProperty({
    example: 'f.diallo@etudiant.isseg.edu',
    description: 'Adresse e-mail du compte étudiant (unique sur la plateforme)',
  })
  @TrimString()
  @IsEmail({}, { message: 'Adresse e-mail invalide' })
  @MaxLength(254)
  email: string;

  @ApiProperty({
    example: '2005-03-14',
    description: 'Date de naissance au format AAAA-MM-JJ (date seule, sans heure)',
  })
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'La date de naissance doit être au format AAAA-MM-JJ',
  })
  @IsISO8601({ strict: true }, { message: 'Date de naissance invalide' })
  dateNaissance: string;

  @ApiPropertyOptional({ example: '+224 620 00 00 00' })
  @IsOptional()
  @TrimString()
  @IsString()
  @IsNotEmpty()
  @MaxLength(30)
  telephone?: string;

  @ApiPropertyOptional({
    example: 'INE-EXEMPLE-0001',
    description:
      "Identifiant National Étudiant fourni par Parcoursup. Optionnel (étudiant hors Parcoursup), " +
      `unique, espaces de début et de fin supprimés, ${INE_MAX_LENGTH} caractères au plus. ` +
      "Jamais déduit du matricule ISSEG.",
    maxLength: INE_MAX_LENGTH,
  })
  @IsOptional()
  @TrimString()
  @IsString()
  @IsNotEmpty({ message: "L'INE ne peut pas être vide" })
  @MaxLength(INE_MAX_LENGTH)
  ine?: string;
}
