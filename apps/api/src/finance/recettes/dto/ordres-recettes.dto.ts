import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ActionOrdreRecettes, OrigineRecette, StatutOrdreRecettes } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsISO8601,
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
import { PaginationDto, PaginationMetaDto } from '../../../common/dto/pagination.dto';
import { ActeurFinanceDto } from '../../common/acteur.dto';
import { FORME_MONTANT } from '../../engagements/dto/engagements.dto';

export const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
/**
 * Garde la valeur reçue telle quelle : la conversion implicite du ValidationPipe
 * transformerait un nombre JSON (flottant) en chaîne, qui passerait alors le contrôle.
 */
export const valeurBrute = ({ obj, key }: { obj: Record<string, unknown>; key: string }) => obj[key];
export const MESSAGE_MONTANT =
  'montant : nombre décimal positif en chaîne (ex. « 1500000 » ou « 1500000.50 »)';
export const DATE_SEULE = /^\d{4}-\d{2}-\d{2}$/;
export const EXERCICE_MIN = 2000;
export const EXERCICE_MAX = 2100;

/** Champ facultatif qui ne s'efface pas : `null` est refusé. */
const siFourni = ValidateIf((_objet: object, valeur: unknown) => valeur !== undefined);
/** Champ facultatif qui accepte `null` pour effacer la valeur. */
const siRenseigne = ValidateIf((_objet: object, valeur: unknown) => valeur !== undefined && valeur !== null);

const DESCRIPTION_ORIGINE =
  'SUBVENTION_ETAT ou AUTRE (partie versante obligatoire). Jamais les frais d’inscription ou de ' +
  'réinscription : payés sur parcoursupguinee.org, ils ne sont pas encaissés par l’ISSEG.';

export class CreerOrdreRecettesDto {
  @ApiProperty({ maxLength: 500, example: 'Subvention de fonctionnement — 1er trimestre' })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  objet: string;

  @ApiProperty({ enum: OrigineRecette, description: DESCRIPTION_ORIGINE })
  @IsEnum(OrigineRecette)
  origine: OrigineRecette;

  @ApiPropertyOptional({ maxLength: 300, description: 'Partie versante (obligatoire pour AUTRE)' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(300)
  debiteur?: string;

  @ApiProperty({ example: '250000000', description: 'Montant en GNF (chaîne décimale, strictement positif)' })
  @Transform(valeurBrute)
  @IsString()
  @Matches(FORME_MONTANT, { message: MESSAGE_MONTANT })
  montant: string;

  @ApiProperty({ minimum: EXERCICE_MIN, maximum: EXERCICE_MAX, example: 2027 })
  @Type(() => Number)
  @IsInt()
  @Min(EXERCICE_MIN)
  @Max(EXERCICE_MAX)
  exercice: number;

  @ApiPropertyOptional({ maxLength: 100, description: 'Ligne budgétaire d’imputation' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  imputationBudgetaire?: string;

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  observations?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Clé d’idempotence : renvoyer la même clé rejoue la création sans doublon',
  })
  @IsOptional()
  @IsUUID()
  cleIdempotence?: string;
}

/** Modification d'un brouillon : seuls les champs fournis changent. */
export class ModifierOrdreRecettesDto {
  @ApiProperty({ minimum: 1, description: 'Version lue (verrou optimiste)' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  version: number;

  @ApiPropertyOptional({ maxLength: 500 })
  @siFourni
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  objet?: string;

  @ApiPropertyOptional({ enum: OrigineRecette, description: DESCRIPTION_ORIGINE })
  @siFourni
  @IsEnum(OrigineRecette)
  origine?: OrigineRecette;

  @ApiPropertyOptional({ maxLength: 300, nullable: true })
  @siRenseigne
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(300)
  debiteur?: string | null;

  @ApiPropertyOptional({ example: '250000000' })
  @siFourni
  @Transform(valeurBrute)
  @IsString()
  @Matches(FORME_MONTANT, { message: MESSAGE_MONTANT })
  montant?: string;

  @ApiPropertyOptional({ minimum: EXERCICE_MIN, maximum: EXERCICE_MAX })
  @siFourni
  @Type(() => Number)
  @IsInt()
  @Min(EXERCICE_MIN)
  @Max(EXERCICE_MAX)
  exercice?: number;

  @ApiPropertyOptional({ maxLength: 100, nullable: true })
  @siRenseigne
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  imputationBudgetaire?: string | null;

  @ApiPropertyOptional({ maxLength: 1000, nullable: true })
  @siRenseigne
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  observations?: string | null;
}

export class VersionOrdreRecettesDto {
  @ApiProperty({ minimum: 1, description: 'Version lue (verrou optimiste)' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  version: number;
}

export class RecouvrerOrdreRecettesDto extends VersionOrdreRecettesDto {
  @ApiProperty({ example: '2027-02-10', description: 'Date du recouvrement (AAAA-MM-JJ), pas dans le futur' })
  @Matches(DATE_SEULE, { message: 'dateRecouvrement : date au format AAAA-MM-JJ attendue' })
  @IsISO8601({ strict: true }, { message: 'dateRecouvrement : date invalide' })
  dateRecouvrement: string;

  @ApiPropertyOptional({ maxLength: 200, description: 'Référence du versement (avis de crédit…)' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  reference?: string;
}

export class AnnulerOrdreRecettesDto extends VersionOrdreRecettesDto {
  @ApiProperty({ maxLength: 1000 })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  motif: string;
}

export class AjouterPieceOrdreRecettesDto {
  @ApiProperty({
    format: 'uuid',
    description:
      'Fichier déposé par vous (POST /fichiers) avec entity=OrdreRecettes et entityId=identifiant de l’ordre',
  })
  @IsUUID()
  fichierId: string;
}

export class ListOrdresRecettesQueryDto extends PaginationDto {
  @ApiPropertyOptional({ enum: StatutOrdreRecettes })
  @IsOptional()
  @IsEnum(StatutOrdreRecettes)
  statut?: StatutOrdreRecettes;

  @ApiPropertyOptional({ enum: OrigineRecette })
  @IsOptional()
  @IsEnum(OrigineRecette)
  origine?: OrigineRecette;

  @ApiPropertyOptional({ minimum: EXERCICE_MIN, maximum: EXERCICE_MAX })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(EXERCICE_MIN)
  @Max(EXERCICE_MAX)
  exercice?: number;

  @ApiPropertyOptional({
    maxLength: 100,
    description: 'Recherche dans le numéro, l’objet, la partie versante',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  q?: string;
}

export class OrdreRecettesResponseDto {
  @ApiProperty() id: string;
  @ApiProperty({ nullable: true, type: String, example: 'OR-2027-00003' }) numero: string | null;
  @ApiProperty() objet: string;
  @ApiProperty({ enum: OrigineRecette }) origine: OrigineRecette;
  @ApiProperty({ nullable: true, type: String }) debiteur: string | null;
  @ApiProperty({ example: '250000000.00', description: 'Montant en GNF (chaîne décimale)' }) montant: string;
  @ApiProperty() exercice: number;
  @ApiProperty({ nullable: true, type: String }) imputationBudgetaire: string | null;
  @ApiProperty({ nullable: true, type: String }) observations: string | null;
  @ApiProperty({ enum: StatutOrdreRecettes }) statut: StatutOrdreRecettes;
  @ApiProperty({ nullable: true, type: String, example: '2027-02-10' }) dateRecouvrement: string | null;
  @ApiProperty({ nullable: true, type: String }) referenceRecouvrement: string | null;
  @ApiProperty({ nullable: true, type: String }) motifAnnulation: string | null;
  @ApiProperty() createurId: string;
  @ApiProperty() version: number;
  @ApiProperty() createdAt: Date;
  @ApiProperty() updatedAt: Date;
}

export class PieceOrdreRecettesDto {
  @ApiProperty() fichierId: string;
  @ApiProperty() nomOriginal: string;
  @ApiProperty() typeMime: string;
  @ApiProperty() taille: number;
  @ApiProperty() sha256: string;
  @ApiProperty() ajouteParId: string;
  @ApiProperty() ajouteLe: Date;
}

export class HistoriqueOrdreRecettesDto {
  @ApiProperty() id: string;
  @ApiProperty({ enum: ActionOrdreRecettes }) action: ActionOrdreRecettes;
  @ApiProperty({ enum: StatutOrdreRecettes, nullable: true }) statutAvant: StatutOrdreRecettes | null;
  @ApiProperty({ enum: StatutOrdreRecettes }) statutApres: StatutOrdreRecettes;
  @ApiProperty({ nullable: true, type: String }) motif: string | null;
  @ApiProperty({ nullable: true, type: Object }) details: unknown;
  @ApiProperty() acteurId: string;
  @ApiProperty({ type: ActeurFinanceDto }) acteur: ActeurFinanceDto;
  @ApiProperty() createdAt: Date;
}

export class OrdreRecettesDetailDto extends OrdreRecettesResponseDto {
  @ApiProperty({ type: [PieceOrdreRecettesDto] }) pieces: PieceOrdreRecettesDto[];
  @ApiProperty({ type: [HistoriqueOrdreRecettesDto] }) historique: HistoriqueOrdreRecettesDto[];
}

export class PaginatedOrdresRecettesResponseDto {
  @ApiProperty({ type: [OrdreRecettesResponseDto] }) data: OrdreRecettesResponseDto[];
  @ApiProperty({ type: PaginationMetaDto }) meta: PaginationMetaDto;
}
