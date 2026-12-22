import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { StatutEmploi } from '@prisma/client';
import { IsDateString, IsEnum, IsNotEmpty, IsOptional, IsString, IsUUID, Matches, MaxLength } from 'class-validator';

/** Format du matricule : lettres, chiffres, « - », « _ », « . » ou « / », sans espace. */
export const FORMAT_MATRICULE_PERSONNEL = /^[A-Za-z0-9][A-Za-z0-9_./-]*$/;
export const MESSAGE_FORMAT_MATRICULE_PERSONNEL =
  'Le matricule ne contient que des lettres, des chiffres, « - », « _ », « . » ou « / »';

/**
 * Création d'une fiche du personnel, rattachée à un compte `Utilisateur`
 * existant (nom et prénom viennent du compte).
 *
 * Ni `actif` (toujours créée active), ni `salaire` ne sont acceptés : la
 * whitelist globale les refuse. Le salaire relève du futur module de paie.
 */
export class CreatePersonnelDto {
  @ApiProperty({
    format: 'uuid',
    description: 'UUID du compte utilisateur à rattacher (une seule fiche par compte)',
  })
  @IsUUID()
  utilisateurId: string;

  @ApiProperty({ example: 'PERS-2026-001', description: 'Matricule unique du personnel' })
  @IsString()
  @Matches(FORMAT_MATRICULE_PERSONNEL, { message: MESSAGE_FORMAT_MATRICULE_PERSONNEL })
  @MaxLength(30)
  matricule: string;

  @ApiProperty({ example: 'Enseignant-chercheur' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  poste: string;

  @ApiProperty({ enum: StatutEmploi, example: StatutEmploi.FONCTIONNAIRE })
  @IsEnum(StatutEmploi)
  statutEmploi: StatutEmploi;

  @ApiProperty({ example: '2020-09-01', description: 'Date d\'embauche (ISO 8601)' })
  @IsDateString()
  dateEmbauche: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'UUID du département de rattachement' })
  @IsOptional()
  @IsUUID()
  departementId?: string;
}
