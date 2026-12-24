import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { StatutCongeAcademique } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  IsDateString,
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
const DATE_SEULE = /^\d{4}-\d{2}-\d{2}$/;
const MESSAGE_DATE = 'date attendue au format AAAA-MM-JJ';

export class CreerCongeDto {
  @ApiProperty({ example: 'ISSEG-2026-0042', description: 'Matricule ISSEG de l’étudiant' })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(50)
  matricule: string;

  @ApiProperty({ example: 'MALADIE', description: 'Code du motif, parmi CONGE_MOTIFS' })
  @Transform(majuscules)
  @IsString()
  @Matches(/^[A-Z][A-Z0-9_]*$/, { message: 'motif : code en majuscules attendu' })
  motif: string;

  @ApiProperty({ maxLength: 2000, description: 'Exposé des motifs de la demande' })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  justification: string;

  @ApiProperty({ example: '2027-01-15' })
  @Matches(DATE_SEULE, { message: `dateDebut : ${MESSAGE_DATE}` })
  @IsDateString({ strict: true }, { message: `dateDebut : ${MESSAGE_DATE}` })
  dateDebut: string;

  @ApiProperty({ example: '2027-07-14', description: 'Dernier jour du congé (inclus)' })
  @Matches(DATE_SEULE, { message: `dateFin : ${MESSAGE_DATE}` })
  @IsDateString({ strict: true }, { message: `dateFin : ${MESSAGE_DATE}` })
  dateFin: string;
}

export class VersionCongeDto {
  @ApiProperty({ minimum: 1, description: 'Version lue (verrou optimiste)' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  version: number;
}

export class ModifierCongeDto extends VersionCongeDto {
  @ApiPropertyOptional({ example: 'ACCIDENT' })
  @IsOptional()
  @Transform(majuscules)
  @IsString()
  @Matches(/^[A-Z][A-Z0-9_]*$/, { message: 'motif : code en majuscules attendu' })
  motif?: string;

  @ApiPropertyOptional({ maxLength: 2000 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  justification?: string;

  @ApiPropertyOptional({ example: '2027-01-15' })
  @IsOptional()
  @Matches(DATE_SEULE, { message: `dateDebut : ${MESSAGE_DATE}` })
  @IsDateString({ strict: true }, { message: `dateDebut : ${MESSAGE_DATE}` })
  dateDebut?: string;

  @ApiPropertyOptional({ example: '2027-07-14' })
  @IsOptional()
  @Matches(DATE_SEULE, { message: `dateFin : ${MESSAGE_DATE}` })
  @IsDateString({ strict: true }, { message: `dateFin : ${MESSAGE_DATE}` })
  dateFin?: string;
}

export class AnnulerCongeDto extends VersionCongeDto {
  @ApiProperty({ maxLength: 500 })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  motif: string;
}

export class AjouterPieceCongeDto {
  @ApiProperty({
    format: 'uuid',
    description:
      'Fichier déposé par POST /fichiers avec entity=CongeAcademique et entityId=identifiant de la demande',
  })
  @IsUUID()
  fichierId: string;
}

export class ListCongesQueryDto extends PaginationDto {
  @ApiPropertyOptional({ enum: StatutCongeAcademique })
  @IsOptional()
  @IsEnum(StatutCongeAcademique)
  statut?: StatutCongeAcademique;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  etudiantId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  anneeId?: string;

  @ApiPropertyOptional({ description: 'Recherche dans le matricule, le nom et le prénom' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  q?: string;
}

export class EtudiantCongeDto {
  @ApiProperty() id: string;
  @ApiProperty({ nullable: true, type: String }) matricule: string | null;
  @ApiProperty() nom: string;
  @ApiProperty() prenom: string;
}

export class PieceCongeDto {
  @ApiProperty() fichierId: string;
  @ApiProperty() nomOriginal: string;
  @ApiProperty() typeMime: string;
  @ApiProperty() taille: number;
  @ApiProperty() sha256: string;
  @ApiProperty() ajouteParId: string;
  @ApiProperty() ajouteLe: Date;
}

export class CircuitCongeDto {
  @ApiProperty() instanceId: string;
  @ApiProperty() statut: string;
  @ApiProperty({ nullable: true, type: String, description: 'Code de l’étape en cours' })
  etapeEnCours: string | null;
  @ApiProperty({ nullable: true, type: Date }) echeance: Date | null;
}

export class CongeDto {
  @ApiProperty() id: string;
  @ApiProperty({ type: EtudiantCongeDto }) etudiant: EtudiantCongeDto;
  @ApiProperty() anneeId: string;
  @ApiProperty() motif: string;
  @ApiProperty() justification: string;
  @ApiProperty({ example: '2027-01-15' }) dateDebut: string;
  @ApiProperty({ example: '2027-07-14' }) dateFin: string;
  @ApiProperty({ description: 'Nombre de jours, bornes incluses' }) dureeJours: number;
  @ApiProperty({ enum: StatutCongeAcademique }) statut: StatutCongeAcademique;
  @ApiProperty({ nullable: true, type: String }) instanceCircuitId: string | null;
  @ApiProperty() saisieParId: string;
  @ApiProperty({ nullable: true, type: Date }) soumisLe: Date | null;
  @ApiProperty({ nullable: true, type: Date }) decideLe: Date | null;
  @ApiProperty({ nullable: true, type: String }) decideParId: string | null;
  @ApiProperty({ nullable: true, type: String }) commentaireDecision: string | null;
  @ApiProperty({ nullable: true, type: Date }) annuleLe: Date | null;
  @ApiProperty({ nullable: true, type: String }) motifAnnulation: string | null;
  @ApiProperty() version: number;
  @ApiProperty() createdAt: Date;
}

export class CongeDetailDto extends CongeDto {
  @ApiProperty({ type: [PieceCongeDto] }) pieces: PieceCongeDto[];
  @ApiProperty({ type: CircuitCongeDto, nullable: true }) circuit: CircuitCongeDto | null;
}

export class PaginatedCongesResponseDto {
  @ApiProperty({ type: [CongeDto] }) data: CongeDto[];
  @ApiProperty({ type: PaginationMetaDto }) meta: PaginationMetaDto;
}
