import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  SensAvisLecture,
  StatutPublication,
  TypePiecePublication,
  TypePublication,
} from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  ArrayUnique,
  IsArray,
  IsEnum,
  IsIn,
  IsInt,
  IsISO8601,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
} from 'class-validator';
import { PaginationDto, PaginationMetaDto } from '../../common/dto/pagination.dto';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const trimListe = ({ value }: { value: unknown }) =>
  Array.isArray(value)
    ? value.map((v: unknown) => (typeof v === 'string' ? v.trim().replace(/\s+/g, ' ') : v))
    : value;

/** Date seule AAAA-MM-JJ. */
function DateSeule(): PropertyDecorator {
  return (cible, cle) => {
    Matches(/^\d{4}-\d{2}-\d{2}$/, { message: `${String(cle)} : format AAAA-MM-JJ attendu` })(cible, cle);
    IsISO8601({ strict: true }, { message: `${String(cle)} : date invalide` })(cible, cle);
  };
}

export class VersionPublicationDto {
  @ApiProperty({ minimum: 1, description: 'Version lue (verrou optimiste)' })
  @IsInt()
  @Min(1)
  version: number;
}

export class EnregistrerPublicationDto {
  @ApiProperty({ enum: TypePublication })
  @IsEnum(TypePublication)
  type: TypePublication;

  @ApiProperty({ maxLength: 300 })
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(300)
  titre: string;

  @ApiProperty({ type: [String], description: 'Noms des auteurs, dans l’ordre de signature' })
  @Transform(trimListe)
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(30)
  @ArrayUnique()
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  @MaxLength(150, { each: true })
  auteurs: string[];

  @ApiPropertyOptional({ maxLength: 5000 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(5000)
  resume?: string;

  @ApiPropertyOptional({ example: 'Pesso', description: 'NUMERO_REVUE seulement, parmi EDITIONS_REVUES' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  revue?: string;

  @ApiPropertyOptional({ example: 'Vol. 3, n° 2', description: 'NUMERO_REVUE seulement' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  numeroRevue?: string;
}

/** Remplace toute la notice : un champ facultatif absent est effacé. */
export class ModifierPublicationDto extends EnregistrerPublicationDto {
  @ApiProperty({ minimum: 1 })
  @IsInt()
  @Min(1)
  version: number;
}

export class DonnerAvisDto {
  @ApiProperty({ maxLength: 150, description: 'Nom du membre du comité de lecture' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : value,
  )
  @IsString()
  @MinLength(2)
  @MaxLength(150)
  lecteur: string;

  @ApiProperty({ enum: SensAvisLecture })
  @IsEnum(SensAvisLecture)
  sens: SensAvisLecture;

  @ApiPropertyOptional({ maxLength: 5000 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(5000)
  commentaire?: string;
}

export const DECISIONS_COMITE = ['ACCEPTEE', 'A_REVISER', 'REJETEE'] as const;

export class DeciderPublicationDto extends VersionPublicationDto {
  @ApiProperty({ enum: DECISIONS_COMITE })
  @IsIn(DECISIONS_COMITE)
  decision: (typeof DECISIONS_COMITE)[number];

  @ApiProperty({ example: '2026-12-20', description: 'Date de réunion du comité' })
  @DateSeule()
  dateDecision: string;

  @ApiPropertyOptional({ maxLength: 2000, description: 'Obligatoire pour une révision ou un rejet' })
  @ValidateIf((dto: DeciderPublicationDto) => dto.decision !== 'ACCEPTEE' || dto.motif !== undefined)
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'motif : obligatoire pour une révision ou un rejet' })
  @MaxLength(2000)
  motif?: string;
}

export class AttribuerIsbnDto extends VersionPublicationDto {
  @ApiProperty({ example: '978-2-1234-5680-3', description: 'ISBN-13, tirets et espaces admis' })
  @IsString()
  @MaxLength(30)
  isbn: string;

  @ApiPropertyOptional({ maxLength: 500, description: 'Obligatoire pour remplacer un ISBN déjà attribué' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  motif?: string;
}

export class PublierDto extends VersionPublicationDto {
  @ApiProperty({ example: '2026-12-25' })
  @DateSeule()
  datePublication: string;

  @ApiPropertyOptional({
    description: 'Code d’archive existant ; absent, il est attribué par le registre PUBLICATIONS',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Matches(/^[A-Za-z0-9][A-Za-z0-9 ./_-]{0,49}$/, {
    message: 'codeArchive : 50 caractères au plus (lettres, chiffres, espace, « . / _ - »)',
  })
  codeArchive?: string;
}

export class DeposerBibliothequeDto extends VersionPublicationDto {
  @ApiProperty({ example: '2026-12-25' })
  @DateSeule()
  dateDepot: string;

  @ApiProperty({ minimum: 1, maximum: 1000 })
  @IsInt()
  @Min(1)
  @Max(1000)
  exemplaires: number;
}

export class RetirerPublicationDto extends VersionPublicationDto {
  @ApiProperty({ maxLength: 1000 })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  motif: string;
}

export class AjouterPiecePublicationDto {
  @ApiProperty({
    format: 'uuid',
    description: 'Fichier déposé par vous avec entity=Publication et entityId=identifiant de la publication',
  })
  @IsUUID()
  fichierId: string;

  @ApiProperty({ enum: TypePiecePublication })
  @IsEnum(TypePiecePublication)
  type: TypePiecePublication;
}

export class ListPublicationsQueryDto extends PaginationDto {
  @ApiPropertyOptional({ enum: StatutPublication })
  @IsOptional()
  @IsEnum(StatutPublication)
  statut?: StatutPublication;

  @ApiPropertyOptional({ enum: TypePublication })
  @IsOptional()
  @IsEnum(TypePublication)
  type?: TypePublication;

  @ApiPropertyOptional({ maxLength: 100, description: 'Partie du titre' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  q?: string;
}

export class CataloguePublicationsQueryDto extends PaginationDto {
  @ApiPropertyOptional({ enum: TypePublication })
  @IsOptional()
  @IsEnum(TypePublication)
  type?: TypePublication;

  @ApiPropertyOptional({ maxLength: 100, description: 'Partie du titre' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  q?: string;
}

// ── Réponses ────────────────────────────────────────────────────────────────

/** Notice d'une publication parue, visible de tout compte connecté. */
export class NoticePublicationDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ enum: TypePublication }) type: TypePublication;
  @ApiProperty() titre: string;
  @ApiProperty({ type: [String] }) auteurs: string[];
  @ApiProperty({ nullable: true, type: String }) revue: string | null;
  @ApiProperty({ nullable: true, type: String }) numeroRevue: string | null;
  @ApiProperty({ nullable: true, type: String }) isbn: string | null;
  @ApiProperty({ nullable: true, type: String, example: '2026-12-25' }) datePublication: string | null;
  @ApiProperty({ nullable: true, type: String }) codeArchive: string | null;
}

export class PublicationDto extends NoticePublicationDto {
  @ApiProperty({ enum: StatutPublication }) statut: StatutPublication;
  @ApiProperty() tour: number;
  @ApiProperty() version: number;
  @ApiProperty() creeLe: Date;
}

export class AvisLectureDto {
  @ApiProperty() tour: number;
  @ApiProperty() lecteur: string;
  @ApiProperty({ enum: SensAvisLecture }) sens: SensAvisLecture;
  @ApiProperty({ nullable: true, type: String }) commentaire: string | null;
  @ApiProperty() saisiLe: Date;
}

export class PiecePublicationDto {
  @ApiProperty({ format: 'uuid' }) fichierId: string;
  @ApiProperty({ enum: TypePiecePublication }) type: TypePiecePublication;
  @ApiProperty() tour: number;
  @ApiProperty() nomOriginal: string;
  @ApiProperty() typeMime: string;
  @ApiProperty() taille: number;
  @ApiProperty() ajouteeLe: Date;
}

export class PublicationDetailDto extends PublicationDto {
  @ApiProperty({ nullable: true, type: String }) resume: string | null;
  @ApiProperty({ nullable: true, type: String }) dateDecision: string | null;
  @ApiProperty({ nullable: true, type: String }) motifDecision: string | null;
  @ApiProperty({ nullable: true, type: Date }) isbnAttribueLe: Date | null;
  @ApiProperty({ nullable: true, type: String }) depotBibliothequeLe: string | null;
  @ApiProperty({ nullable: true, type: Number }) exemplairesBibliotheque: number | null;
  @ApiProperty({ nullable: true, type: String }) motifRetrait: string | null;
  @ApiProperty({ type: [AvisLectureDto] }) avis: AvisLectureDto[];
  @ApiProperty({ type: [PiecePublicationDto] }) pieces: PiecePublicationDto[];
}

export class PaginatedPublicationsDto {
  @ApiProperty({ type: [PublicationDto] }) data: PublicationDto[];
  @ApiProperty({ type: PaginationMetaDto }) meta: PaginationMetaDto;
}

export class PaginatedCataloguePublicationsDto {
  @ApiProperty({ type: [NoticePublicationDto] }) data: NoticePublicationDto[];
  @ApiProperty({ type: PaginationMetaDto }) meta: PaginationMetaDto;
}
