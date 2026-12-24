import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { StatutSignalementScolarite, TypeSignalementScolarite } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { PaginationDto, PaginationMetaDto } from '../../../common/dto/pagination.dto';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const majuscules = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toUpperCase() : value;

/** Contenu d'un signalement, commun au dépôt par l'étudiant et par la Scolarité. */
export class ContenuSignalementDto {
  @ApiProperty({ enum: TypeSignalementScolarite })
  @Transform(majuscules)
  @IsEnum(TypeSignalementScolarite)
  type: TypeSignalementScolarite;

  @ApiPropertyOptional({
    example: 'DATE_NAISSANCE',
    description: 'État civil seulement : code du champ, parmi SIGNALEMENT_ETAT_CIVIL_CHAMPS',
  })
  @IsOptional()
  @Transform(majuscules)
  @IsString()
  @Matches(/^[A-Z][A-Z0-9_]*$/, { message: 'champ : code en majuscules attendu' })
  champ?: string;

  @ApiPropertyOptional({ maxLength: 200, description: 'État civil seulement : valeur constatée (erronée)' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  valeurConstatee?: string;

  @ApiPropertyOptional({ maxLength: 200, description: 'État civil seulement : valeur attendue (correcte)' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  valeurAttendue?: string;

  @ApiProperty({ maxLength: 2000, description: 'Exposé du problème (document concerné, circonstances…)' })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  description: string;
}

/** Signalement ouvert par la Scolarité pour un étudiant. */
export class CreerSignalementDto extends ContenuSignalementDto {
  @ApiProperty({ example: 'ISSEG-2026-0042', description: 'Matricule ISSEG de l’étudiant' })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(50)
  matricule: string;
}

export class VersionSignalementDto {
  @ApiProperty({ minimum: 1, description: 'Version lue (verrou optimiste)' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  version: number;
}

export class TransmettreSignalementDto extends VersionSignalementDto {
  @ApiPropertyOptional({
    maxLength: 200,
    example: 'Service des examens',
    description:
      'Destinataire (texte libre). Par défaut, celui de la configuration pour ce type ; obligatoire sans défaut.',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  destinataire?: string;

  @ApiPropertyOptional({ maxLength: 1000, description: 'Référence du bordereau, observations…' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  commentaire?: string;
}

export class CloreSignalementDto extends VersionSignalementDto {
  @ApiProperty({ maxLength: 500, description: 'Motif de clôture (corrigé, non fondé, réponse reçue…)' })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  motif: string;
}

export class ListSignalementsQueryDto extends PaginationDto {
  @ApiPropertyOptional({ enum: StatutSignalementScolarite })
  @IsOptional()
  @IsEnum(StatutSignalementScolarite)
  statut?: StatutSignalementScolarite;

  @ApiPropertyOptional({ enum: TypeSignalementScolarite })
  @IsOptional()
  @IsEnum(TypeSignalementScolarite)
  type?: TypeSignalementScolarite;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  etudiantId?: string;

  @ApiPropertyOptional({ description: 'Recherche dans le matricule, le nom et le prénom' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  q?: string;
}

/** Filtres de l'étudiant sur ses propres signalements. */
export class MesSignalementsQueryDto extends PaginationDto {
  @ApiPropertyOptional({ enum: StatutSignalementScolarite })
  @IsOptional()
  @IsEnum(StatutSignalementScolarite)
  statut?: StatutSignalementScolarite;

  @ApiPropertyOptional({ enum: TypeSignalementScolarite })
  @IsOptional()
  @IsEnum(TypeSignalementScolarite)
  type?: TypeSignalementScolarite;
}

export class EtudiantSignalementDto {
  @ApiProperty() id: string;
  @ApiProperty({ nullable: true, type: String }) matricule: string | null;
  @ApiProperty() nom: string;
  @ApiProperty() prenom: string;
}

/** Ligne de liste : sans l'exposé ni les valeurs, lus au détail. */
export class SignalementDto {
  @ApiProperty() id: string;
  @ApiProperty({ type: EtudiantSignalementDto }) etudiant: EtudiantSignalementDto;
  @ApiProperty({ enum: TypeSignalementScolarite }) type: TypeSignalementScolarite;
  @ApiProperty({ nullable: true, type: String }) champ: string | null;
  @ApiProperty({ enum: StatutSignalementScolarite }) statut: StatutSignalementScolarite;
  @ApiProperty() signaleParId: string;
  @ApiProperty({ description: 'Vrai si l’étudiant a déposé le signalement lui-même' })
  parEtudiant: boolean;
  @ApiProperty({ nullable: true, type: Date }) transmisLe: Date | null;
  @ApiProperty({ nullable: true, type: String }) transmisA: string | null;
  @ApiProperty({ nullable: true, type: Date }) closLe: Date | null;
  @ApiProperty() version: number;
  @ApiProperty() createdAt: Date;
}

export class SignalementDetailDto extends SignalementDto {
  @ApiProperty({ nullable: true, type: String }) valeurConstatee: string | null;
  @ApiProperty({ nullable: true, type: String }) valeurAttendue: string | null;
  @ApiProperty() description: string;
  @ApiProperty({ nullable: true, type: String }) transmisParId: string | null;
  @ApiProperty({ nullable: true, type: String }) commentaireTransmission: string | null;
  @ApiProperty({ nullable: true, type: String }) closParId: string | null;
  @ApiProperty({ nullable: true, type: String }) motifCloture: string | null;
}

export class PaginatedSignalementsResponseDto {
  @ApiProperty({ type: [SignalementDto] }) data: SignalementDto[];
  @ApiProperty({ type: PaginationMetaDto }) meta: PaginationMetaDto;
}
