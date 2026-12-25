import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { StatutImportParcoursup, StatutLigneParcoursup } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsEnum, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { PaginationDto, PaginationMetaDto } from '../../../common/dto/pagination.dto';
import { TrimString } from '../../etudiants/dto/etudiant.transforms';

/** Champs du formulaire multipart, à côté de `fichier`. */
export class DeposerImportParcoursupDto {
  @ApiProperty({ format: 'uuid', description: 'Année universitaire des dossiers à créer' })
  @IsUUID()
  anneeId: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Classe des lignes dont le fichier n’indique pas la classe',
  })
  // Un champ de formulaire laissé vide arrive en chaîne vide.
  @Transform(({ value }: { value: unknown }) => (value === '' ? undefined : value))
  @IsOptional()
  @IsUUID()
  classeParDefautId?: string;
}

export class ListImportsParcoursupQueryDto extends PaginationDto {
  @ApiPropertyOptional({ enum: StatutImportParcoursup })
  @IsOptional()
  @IsEnum(StatutImportParcoursup)
  statut?: StatutImportParcoursup;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  anneeId?: string;
}

export class ListLignesParcoursupQueryDto extends PaginationDto {
  @ApiPropertyOptional({ enum: StatutLigneParcoursup })
  @IsOptional()
  @IsEnum(StatutLigneParcoursup)
  statut?: StatutLigneParcoursup;
}

export class MotifImportParcoursupDto {
  @ApiProperty({ maxLength: 500, description: 'Motif obligatoire, conservé dans le rapport' })
  @TrimString()
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  motif: string;
}

/** Nombre de lignes par sort : le rapport de réconciliation. */
export class BilanImportParcoursupDto {
  @ApiProperty({ description: 'Étudiants inconnus, à créer avec leur dossier' }) A_CREER: number;
  @ApiProperty({ description: 'Étudiants connus, dossier de l’année à créer' }) A_RATTACHER: number;
  @ApiProperty() DOUBLON: number;
  @ApiProperty() REJETEE: number;
  @ApiProperty() ECARTEE: number;
  @ApiProperty() IMPORTEE: number;
}

export class ImportParcoursupResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ enum: StatutImportParcoursup }) statut: StatutImportParcoursup;
  @ApiProperty({ format: 'uuid' }) anneeId: string;
  @ApiProperty({ example: '2026-2027' }) annee: string;
  @ApiProperty({ format: 'uuid', nullable: true, type: String }) classeParDefautId: string | null;
  @ApiProperty() nomFichier: string;
  @ApiProperty() nombreLignes: number;
  @ApiProperty({ type: BilanImportParcoursupDto }) bilan: BilanImportParcoursupDto;
  @ApiProperty() deposeLe: Date;
  @ApiProperty({ nullable: true, type: Date }) valideLe: Date | null;
  @ApiProperty({ nullable: true, type: Date }) termineLe: Date | null;
  @ApiProperty({ nullable: true, type: Date }) abandonneLe: Date | null;
  @ApiProperty({ nullable: true, type: String }) motifAbandon: string | null;
}

export class ImportParcoursupDetailResponseDto extends ImportParcoursupResponseDto {
  @ApiProperty({ description: 'Empreinte SHA-256 du fichier déposé' }) sha256: string;

  @ApiProperty({
    description: 'Donnée de la plateforme → en-tête reconnu dans le fichier',
    example: { ine: 'INE', dateNaissance: 'Né le' },
  })
  colonnesReconnues: Record<string, string>;

  @ApiProperty({ type: [String], description: 'En-têtes du fichier non repris' })
  colonnesIgnorees: string[];
}

export class DepotImportParcoursupResponseDto extends ImportParcoursupDetailResponseDto {
  @ApiProperty({ description: 'Faux si ce fichier avait déjà un import ouvert, renvoyé tel quel' })
  nouveau: boolean;
}

export class ApplicationImportParcoursupResponseDto extends ImportParcoursupDetailResponseDto {
  @ApiProperty({ description: 'Lignes traitées par cette requête' }) traitees: number;
  @ApiProperty({ description: 'Lignes encore à appliquer : rappeler la route jusqu’à 0' })
  restantes: number;
}

export class PaginatedImportsParcoursupResponseDto {
  @ApiProperty({ type: [ImportParcoursupResponseDto] }) data: ImportParcoursupResponseDto[];
  @ApiProperty({ type: PaginationMetaDto }) meta: PaginationMetaDto;
}

export class LigneParcoursupResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ description: 'Numéro de la ligne dans le fichier' }) numero: number;
  @ApiProperty({ enum: StatutLigneParcoursup }) statut: StatutLigneParcoursup;
  @ApiProperty({ type: [String] }) motifs: string[];
  @ApiProperty({ nullable: true, type: String }) ine: string | null;
  @ApiProperty({ nullable: true, type: String }) nom: string | null;
  @ApiProperty({ nullable: true, type: String }) prenom: string | null;
  @ApiProperty({ nullable: true, type: String }) email: string | null;
  @ApiProperty({ nullable: true, type: String }) dateNaissance: string | null;
  @ApiProperty({ nullable: true, type: String }) telephone: string | null;
  @ApiProperty({ nullable: true, type: String }) codeClasse: string | null;
  @ApiProperty({ nullable: true, type: String }) classeId: string | null;
  @ApiProperty({ nullable: true, type: String }) etudiantId: string | null;
  @ApiProperty({ nullable: true, type: String }) dossierId: string | null;
}

export class PaginatedLignesParcoursupResponseDto {
  @ApiProperty({ type: [LigneParcoursupResponseDto] }) data: LigneParcoursupResponseDto[];
  @ApiProperty({ type: PaginationMetaDto }) meta: PaginationMetaDto;
}
