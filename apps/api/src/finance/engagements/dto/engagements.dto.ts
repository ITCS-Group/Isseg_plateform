import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ActionEngagement, StatutEngagement } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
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
import { PaginationDto, PaginationMetaDto } from '../../../common/dto/pagination.dto';
import { ActeurFinanceDto } from '../../common/acteur.dto';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/** Montant en francs guinéens : chaîne décimale, deux décimales au plus, jamais un flottant. */
export const FORME_MONTANT = /^(?:0|[1-9]\d{0,12})(?:\.\d{1,2})?$/;
/**
 * Garde la valeur reçue telle quelle : la conversion implicite du ValidationPipe
 * transformerait un nombre JSON (flottant) en chaîne, qui passerait alors le contrôle.
 */
const valeurBrute = ({ obj, key }: { obj: Record<string, unknown>; key: string }) => obj[key];
const MESSAGE_MONTANT = 'montant : nombre décimal positif en chaîne (ex. « 1500000 » ou « 1500000.50 »)';

/** Champ facultatif qui ne s'efface pas : `null` est refusé. */
const siFourni = ValidateIf((_objet: object, valeur: unknown) => valeur !== undefined);
/** Champ facultatif qui accepte `null` pour effacer la valeur. */
const siRenseigne = ValidateIf((_objet: object, valeur: unknown) => valeur !== undefined && valeur !== null);

export class CreerEngagementDto {
  @ApiProperty({ maxLength: 500, example: 'Achat de fournitures de bureau' })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  objet: string;

  @ApiProperty({ maxLength: 300, description: 'Fournisseur ou prestataire' })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(300)
  beneficiaire: string;

  @ApiProperty({ example: '1500000', description: 'Montant en GNF (chaîne décimale, strictement positif)' })
  @Transform(valeurBrute)
  @IsString()
  @Matches(FORME_MONTANT, { message: MESSAGE_MONTANT })
  montant: string;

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

  @ApiPropertyOptional({ format: 'uuid', description: 'Type de dépense actif (GET /types-depense)' })
  @IsOptional()
  @IsUUID()
  typeDepenseId?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Clé d’idempotence : renvoyer la même clé rejoue la création sans doublon',
  })
  @IsOptional()
  @IsUUID()
  cleIdempotence?: string;
}

/** Modification d'un brouillon ou d'un dossier rejeté : seuls les champs fournis changent. */
export class ModifierEngagementDto {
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

  @ApiPropertyOptional({ maxLength: 300 })
  @siFourni
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(300)
  beneficiaire?: string;

  @ApiPropertyOptional({ example: '1500000' })
  @siFourni
  @Transform(valeurBrute)
  @IsString()
  @Matches(FORME_MONTANT, { message: MESSAGE_MONTANT })
  montant?: string;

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

  @ApiPropertyOptional({
    format: 'uuid',
    nullable: true,
    description: 'Type de dépense actif ; null le retire',
  })
  @siRenseigne
  @IsUUID()
  typeDepenseId?: string | null;
}

export class VersionEngagementDto {
  @ApiProperty({ minimum: 1, description: 'Version lue (verrou optimiste)' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  version: number;
}

export const DECISIONS_ENGAGEMENT = ['APPROUVE', 'REJETE'] as const;
export type DecisionEngagement = (typeof DECISIONS_ENGAGEMENT)[number];

/**
 * Décision de l'étape en cours : visa du contrôle financier, signature de la
 * Direction ou prise en charge par l'agence comptable. Motif obligatoire
 * pour un rejet.
 */
export class DeciderEngagementDto extends VersionEngagementDto {
  @ApiProperty({ enum: DECISIONS_ENGAGEMENT })
  @IsIn(DECISIONS_ENGAGEMENT)
  decision: DecisionEngagement;

  @ApiPropertyOptional({ maxLength: 1000, description: 'Obligatoire pour un rejet' })
  @ValidateIf((dto: DeciderEngagementDto) => dto.decision === 'REJETE' || dto.motif !== undefined)
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  motif?: string;
}

export class AnnulerEngagementDto extends VersionEngagementDto {
  @ApiProperty({ maxLength: 1000 })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  motif: string;
}

export class AjouterPieceEngagementDto {
  @ApiProperty({
    format: 'uuid',
    description:
      'Fichier déposé par vous (POST /fichiers) avec entity=EngagementDepense et entityId=identifiant du dossier',
  })
  @IsUUID()
  fichierId: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Pièce exigée du type de dépense que ce fichier fournit ; absente : pièce complémentaire',
  })
  @IsOptional()
  @IsUUID()
  pieceExigeeId?: string;
}

/** Rattachement d'une pièce déjà jointe à une pièce exigée (ou retrait du rattachement). */
export class RattacherPieceEngagementDto extends VersionEngagementDto {
  @ApiProperty({ format: 'uuid', nullable: true, type: String, description: 'null : pièce complémentaire' })
  @ValidateIf((_objet: object, valeur: unknown) => valeur !== null)
  @IsUUID()
  pieceExigeeId: string | null;
}

export class ListEngagementsQueryDto extends PaginationDto {
  @ApiPropertyOptional({ enum: StatutEngagement })
  @IsOptional()
  @IsEnum(StatutEngagement)
  statut?: StatutEngagement;

  @ApiPropertyOptional({ description: 'Seulement les dossiers en attente d’une action de vos rôles' })
  @IsOptional()
  @Transform(({ obj }: { obj: Record<string, unknown> }) =>
    obj.aTraiter === 'true' ? true : obj.aTraiter === 'false' ? false : obj.aTraiter,
  )
  @IsBoolean()
  aTraiter?: boolean;

  @ApiPropertyOptional({ maxLength: 100, description: 'Recherche dans le numéro, l’objet, le bénéficiaire' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  q?: string;
}

export class EngagementResponseDto {
  @ApiProperty() id: string;
  @ApiProperty({ nullable: true, type: String, example: 'ENG-2026-00012' }) numero: string | null;
  @ApiProperty() objet: string;
  @ApiProperty() beneficiaire: string;
  @ApiProperty({ example: '1500000.00', description: 'Montant en GNF (chaîne décimale)' }) montant: string;
  @ApiProperty({ nullable: true, type: String }) imputationBudgetaire: string | null;
  @ApiProperty({ nullable: true, type: String }) observations: string | null;
  @ApiProperty({ nullable: true, type: String }) typeDepenseId: string | null;
  @ApiProperty({ enum: StatutEngagement }) statut: StatutEngagement;
  @ApiProperty({ nullable: true, type: String }) motifRejet: string | null;
  @ApiProperty() createurId: string;
  @ApiProperty() version: number;
  @ApiProperty() createdAt: Date;
  @ApiProperty() updatedAt: Date;
}

export class PieceEngagementDto {
  @ApiProperty() fichierId: string;
  @ApiProperty() nomOriginal: string;
  @ApiProperty() typeMime: string;
  @ApiProperty() taille: number;
  @ApiProperty() sha256: string;
  @ApiProperty({ nullable: true, type: String, description: 'Pièce exigée fournie ; null : complémentaire' })
  pieceExigeeId: string | null;
  @ApiProperty() ajouteParId: string;
  @ApiProperty() ajouteLe: Date;
}

export class PieceExigeeEtatDto {
  @ApiProperty() id: string;
  @ApiProperty() code: string;
  @ApiProperty() libelle: string;
  @ApiProperty() obligatoire: boolean;
  @ApiProperty({ type: [String], description: 'Fichiers joints qui la fournissent' }) fichierIds: string[];
  @ApiProperty() fournie: boolean;
}

export class TypeDepenseResumeDto {
  @ApiProperty() id: string;
  @ApiProperty() code: string;
  @ApiProperty() libelle: string;
  @ApiProperty() actif: boolean;
}

/** Liste de contrôle des pièces du type de dépense (F-03). */
export class CompletudeEngagementDto {
  @ApiProperty({ type: TypeDepenseResumeDto, nullable: true }) typeDepense: TypeDepenseResumeDto | null;
  @ApiProperty({ description: 'Toutes les pièces obligatoires actives du type sont fournies' })
  complet: boolean;
  @ApiProperty({ type: [PieceExigeeEtatDto], description: 'Pièces exigées actives du type' })
  piecesExigees: PieceExigeeEtatDto[];
}

export class HistoriqueEngagementDto {
  @ApiProperty() id: string;
  @ApiProperty({ enum: ActionEngagement }) action: ActionEngagement;
  @ApiProperty({ enum: StatutEngagement, nullable: true }) statutAvant: StatutEngagement | null;
  @ApiProperty({ enum: StatutEngagement }) statutApres: StatutEngagement;
  @ApiProperty({ nullable: true, type: String }) motif: string | null;
  @ApiProperty({ nullable: true, type: Object }) details: unknown;
  @ApiProperty() acteurId: string;
  @ApiProperty({ type: ActeurFinanceDto }) acteur: ActeurFinanceDto;
  @ApiProperty() createdAt: Date;
}

export class EngagementDetailDto extends EngagementResponseDto {
  @ApiProperty({ type: [PieceEngagementDto] }) pieces: PieceEngagementDto[];
  @ApiProperty({ type: [HistoriqueEngagementDto] }) historique: HistoriqueEngagementDto[];
  @ApiProperty({ type: CompletudeEngagementDto }) completude: CompletudeEngagementDto;
}

export class PaginatedEngagementsResponseDto {
  @ApiProperty({ type: [EngagementResponseDto] }) data: EngagementResponseDto[];
  @ApiProperty({ type: PaginationMetaDto }) meta: PaginationMetaDto;
}
