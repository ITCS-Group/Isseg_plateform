import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { RegistreCourrier, StatutCourrier } from '@prisma/client';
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
  ValidateIf,
} from 'class-validator';
import { PaginationDto, PaginationMetaDto } from '../../common/dto/pagination.dto';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const FORME_RUBRIQUE = /^[A-Z][A-Z0-9_]*$/;
const DATE_SEULE = /^\d{4}-\d{2}-\d{2}$/;
const MESSAGE_DATE = 'dateCourrier doit être une date AAAA-MM-JJ';

/** Champ facultatif qui ne s'efface pas : `null` est refusé (corrections). */
const siFourni = ValidateIf((_objet: object, valeur: unknown) => valeur !== undefined);

/** Champ facultatif qui accepte `null` pour effacer la valeur (corrections). */
const siRenseigne = ValidateIf((_objet: object, valeur: unknown) => valeur !== undefined && valeur !== null);

export class CreerCourrierDto {
  @ApiProperty({ enum: RegistreCourrier, description: 'Registre : arrivée, départ ou acte de la DG' })
  @IsEnum(RegistreCourrier)
  registre: RegistreCourrier;

  @ApiProperty({ example: 'CIRCULAIRE', description: 'Rubrique du chrono (liste configurée)' })
  @Matches(FORME_RUBRIQUE, { message: 'rubrique doit être un code (majuscules, chiffres et « _ »)' })
  @MaxLength(50)
  rubrique: string;

  @ApiProperty({ maxLength: 500 })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  objet: string;

  @ApiPropertyOptional({
    maxLength: 300,
    description:
      'Expéditeur (arrivée) ou destinataire (départ) ; obligatoire pour ces registres, absent pour un acte',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(300)
  correspondant?: string;

  @ApiPropertyOptional({
    maxLength: 100,
    description: 'Numéro porté par le courrier reçu (arrivée seulement)',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  numeroOrigine?: string;

  @ApiPropertyOptional({
    example: '2026-12-20',
    description: 'Date portée par la pièce (AAAA-MM-JJ), pas dans le futur',
  })
  @IsOptional()
  @Matches(DATE_SEULE, { message: MESSAGE_DATE })
  @IsDateString({ strict: true }, { message: MESSAGE_DATE })
  dateCourrier?: string;

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  observations?: string;
}

/**
 * Correction d'un enregistrement : seuls les champs fournis changent ; `null`
 * efface un champ facultatif. Le registre et le numéro ne se corrigent jamais.
 */
export class CorrigerCourrierDto {
  @ApiProperty({ minimum: 1, description: 'Version lue (verrou optimiste)' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  version: number;

  @ApiProperty({ maxLength: 500, description: 'Motif de la correction, conservé dans l’historique' })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  motif: string;

  @ApiPropertyOptional({ example: 'NOTE_SERVICE' })
  @siFourni
  @Matches(FORME_RUBRIQUE, { message: 'rubrique doit être un code (majuscules, chiffres et « _ »)' })
  @MaxLength(50)
  rubrique?: string;

  @ApiPropertyOptional({ maxLength: 500 })
  @siFourni
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  objet?: string;

  @ApiPropertyOptional({ maxLength: 300 })
  @siFourni
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(300)
  correspondant?: string;

  @ApiPropertyOptional({ maxLength: 100, nullable: true })
  @siRenseigne
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  numeroOrigine?: string | null;

  @ApiPropertyOptional({ example: '2026-12-20', nullable: true })
  @siRenseigne
  @Matches(DATE_SEULE, { message: MESSAGE_DATE })
  @IsDateString({ strict: true }, { message: MESSAGE_DATE })
  dateCourrier?: string | null;

  @ApiPropertyOptional({ maxLength: 1000, nullable: true })
  @siRenseigne
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  observations?: string | null;
}

export class AnnulerCourrierDto {
  @ApiProperty({ minimum: 1, description: 'Version lue (verrou optimiste)' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  version: number;

  @ApiProperty({ maxLength: 500 })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  motif: string;
}

export class AjouterPieceCourrierDto {
  @ApiProperty({
    format: 'uuid',
    description:
      'Fichier déposé par vous (POST /fichiers) avec entity=Courrier et entityId=identifiant du courrier',
  })
  @IsUUID()
  fichierId: string;
}

export class ListCourriersQueryDto extends PaginationDto {
  @ApiPropertyOptional({ enum: RegistreCourrier })
  @IsOptional()
  @IsEnum(RegistreCourrier)
  registre?: RegistreCourrier;

  @ApiPropertyOptional({ example: 2026, description: 'Année de numérotation' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(2000)
  annee?: number;

  @ApiPropertyOptional({ example: 'CIRCULAIRE' })
  @IsOptional()
  @Matches(FORME_RUBRIQUE)
  @MaxLength(50)
  rubrique?: string;

  @ApiPropertyOptional({ enum: StatutCourrier })
  @IsOptional()
  @IsEnum(StatutCourrier)
  statut?: StatutCourrier;

  @ApiPropertyOptional({
    maxLength: 100,
    description: 'Recherche dans le numéro, l’objet, le correspondant, le numéro d’origine',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  q?: string;
}

export class CourrierResponseDto {
  @ApiProperty() id: string;
  @ApiProperty({ enum: RegistreCourrier }) registre: RegistreCourrier;
  @ApiProperty({ example: 'ARR-2026-00042' }) numero: string;
  @ApiProperty() annee: number;
  @ApiProperty() sequence: number;
  @ApiProperty() rubrique: string;
  @ApiProperty() objet: string;
  @ApiProperty({ nullable: true, type: String }) correspondant: string | null;
  @ApiProperty({ nullable: true, type: String }) numeroOrigine: string | null;
  @ApiProperty({ nullable: true, type: String, example: '2026-12-20' }) dateCourrier: string | null;
  @ApiProperty({ nullable: true, type: String }) observations: string | null;
  @ApiProperty({ enum: StatutCourrier }) statut: StatutCourrier;
  @ApiProperty({ nullable: true, type: String }) motifAnnulation: string | null;
  @ApiProperty({ nullable: true, type: Date }) annuleLe: Date | null;
  @ApiProperty() enregistreParId: string;
  @ApiProperty() version: number;
  @ApiProperty() createdAt: Date;
}

export class PieceCourrierDto {
  @ApiProperty() fichierId: string;
  @ApiProperty() nomOriginal: string;
  @ApiProperty() typeMime: string;
  @ApiProperty() taille: number;
  @ApiProperty() sha256: string;
  @ApiProperty() ajouteParId: string;
  @ApiProperty() ajouteLe: Date;
}

export class CorrectionCourrierDto {
  @ApiProperty() id: string;
  @ApiProperty() auteurId: string;
  @ApiProperty() motif: string;
  @ApiProperty({ type: Object, description: 'Valeurs avant correction des seuls champs modifiés' })
  avant: Record<string, unknown>;
  @ApiProperty({ type: Object, description: 'Valeurs après correction' })
  apres: Record<string, unknown>;
  @ApiProperty() createdAt: Date;
}

export class CourrierDetailDto extends CourrierResponseDto {
  @ApiProperty({ type: [PieceCourrierDto] }) pieces: PieceCourrierDto[];
  @ApiProperty({ type: [CorrectionCourrierDto] }) corrections: CorrectionCourrierDto[];
}

export class PaginatedCourriersResponseDto {
  @ApiProperty({ type: [CourrierResponseDto] }) data: CourrierResponseDto[];
  @ApiProperty({ type: PaginationMetaDto }) meta: PaginationMetaDto;
}

export class RubriquesCourrierResponseDto {
  @ApiProperty({ type: [String], example: ['NOTE_SERVICE', 'CIRCULAIRE'] }) rubriques: string[];
}
