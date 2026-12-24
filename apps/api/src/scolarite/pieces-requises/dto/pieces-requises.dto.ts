import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { StatutDossier, TypeDossierInscription } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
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
import { booleenDeRequete } from '../../../common/dto/booleen-de-requete';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
/** Valeur brute du corps : la conversion implicite ferait de « oui » un `true`. */
const brut =
  (cle: string) =>
  ({ obj }: { obj: Record<string, unknown> }) =>
    obj[cle];
/** Champ facultatif qui accepte `null` pour effacer la valeur. */
const siRenseigne = ValidateIf((_objet: object, valeur: unknown) => valeur !== undefined && valeur !== null);
/** Champ facultatif qui ne s'efface pas : `null` est refusé. */
const siFourni = ValidateIf((_objet: object, valeur: unknown) => valeur !== undefined);

// ── Référentiel ─────────────────────────────────────────────────────────────

export class CreerPieceRequiseDto {
  @ApiProperty({ enum: TypeDossierInscription })
  @IsEnum(TypeDossierInscription)
  typeDossier: TypeDossierInscription;

  @ApiProperty({ example: 'EXTRAIT_NAISSANCE', description: 'Code stable, unique par type de dossier' })
  @Matches(/^[A-Z][A-Z0-9_]*$/, { message: 'code : majuscules, chiffres et « _ » uniquement' })
  @MaxLength(50)
  code: string;

  @ApiProperty({ maxLength: 200, example: "Copie légalisée de l'extrait d'acte de naissance" })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  libelle: string;

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  description?: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @Transform(brut('obligatoire'))
  @IsBoolean()
  obligatoire?: boolean;

  @ApiPropertyOptional({ default: false, description: 'Scan exigé au constat (sinon constat physique seul)' })
  @IsOptional()
  @Transform(brut('fichierExige'))
  @IsBoolean()
  fichierExige?: boolean;

  @ApiPropertyOptional({ default: 1, minimum: 1, maximum: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(20)
  nombreExemplaires?: number;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Réservée à cette filière (ex. un master) ; sinon toutes',
  })
  @IsOptional()
  @IsUUID()
  filiereId?: string;

  @ApiPropertyOptional({ default: 0, description: 'Ordre d’affichage' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(1000)
  ordre?: number;

  @ApiPropertyOptional({ maxLength: 200, example: 'Note n° 24/017 du 12/10/2024' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  source?: string;
}

/** Modification : le type, le code et la filière ne changent pas (créer une autre pièce). */
export class ModifierPieceRequiseDto {
  @ApiPropertyOptional({ maxLength: 200 })
  @siFourni
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  libelle?: string;

  @ApiPropertyOptional({ maxLength: 1000, nullable: true })
  @siRenseigne
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  description?: string | null;

  @ApiPropertyOptional()
  @siFourni
  @Transform(brut('obligatoire'))
  @IsBoolean()
  obligatoire?: boolean;

  @ApiPropertyOptional()
  @siFourni
  @Transform(brut('fichierExige'))
  @IsBoolean()
  fichierExige?: boolean;

  @ApiPropertyOptional({ minimum: 1, maximum: 20 })
  @siFourni
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(20)
  nombreExemplaires?: number;

  @ApiPropertyOptional({ minimum: 0, maximum: 1000 })
  @siFourni
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(1000)
  ordre?: number;

  @ApiPropertyOptional({ description: 'false : la pièce n’est plus exigée ni proposée (jamais supprimée)' })
  @siFourni
  @Transform(brut('actif'))
  @IsBoolean()
  actif?: boolean;

  @ApiPropertyOptional({ maxLength: 200, nullable: true })
  @siRenseigne
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  source?: string | null;
}

export class ListPiecesRequisesQueryDto extends PaginationDto {
  @ApiPropertyOptional({ enum: TypeDossierInscription })
  @IsOptional()
  @IsEnum(TypeDossierInscription)
  typeDossier?: TypeDossierInscription;

  @ApiPropertyOptional({ description: 'true : pièces actives seulement ; false : désactivées seulement' })
  @IsOptional()
  @Transform(booleenDeRequete)
  @IsBoolean()
  actif?: boolean;
}

export class PieceRequiseResponseDto {
  @ApiProperty() id: string;
  @ApiProperty({ enum: TypeDossierInscription }) typeDossier: TypeDossierInscription;
  @ApiProperty() code: string;
  @ApiProperty() libelle: string;
  @ApiProperty({ nullable: true, type: String }) description: string | null;
  @ApiProperty() obligatoire: boolean;
  @ApiProperty() fichierExige: boolean;
  @ApiProperty() nombreExemplaires: number;
  @ApiProperty({ nullable: true, type: String }) filiereId: string | null;
  @ApiProperty() ordre: number;
  @ApiProperty() actif: boolean;
  @ApiProperty({ nullable: true, type: String }) source: string | null;
}

export class PaginatedPiecesRequisesResponseDto {
  @ApiProperty({ type: [PieceRequiseResponseDto] }) data: PieceRequiseResponseDto[];
  @ApiProperty({ type: PaginationMetaDto }) meta: PaginationMetaDto;
}

// ── Pièces d'un dossier ─────────────────────────────────────────────────────

export class ConstaterPieceDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  pieceRequiseId: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Scan déposé par vous (POST /fichiers, entity=DossierInscription, entityId=identifiant du dossier) ; ' +
      'obligatoire si la pièce l’exige',
  })
  @IsOptional()
  @IsUUID()
  fichierId?: string;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  observation?: string;
}

export class RetirerPieceDto {
  @ApiProperty({ maxLength: 500, description: 'Motif du retrait (pièce erronée, illisible, non conforme…)' })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  motif: string;
}

export class FichierPieceDto {
  @ApiProperty() id: string;
  @ApiProperty() nomOriginal: string;
  @ApiProperty() typeMime: string;
  @ApiProperty() taille: number;
  @ApiProperty() sha256: string;
}

export class PieceDossierDto {
  @ApiProperty() id: string;
  @ApiProperty() pieceRequiseId: string;
  @ApiProperty({ type: FichierPieceDto, nullable: true }) fichier: FichierPieceDto | null;
  @ApiProperty({ nullable: true, type: String }) observation: string | null;
  @ApiProperty() constateParId: string;
  @ApiProperty() constateLe: Date;
  @ApiProperty({ nullable: true, type: Date }) retireLe: Date | null;
  @ApiProperty({ nullable: true, type: String }) retireParId: string | null;
  @ApiProperty({ nullable: true, type: String }) motifRetrait: string | null;
}

export class LigneChecklistDto {
  @ApiProperty({ type: PieceRequiseResponseDto }) pieceRequise: PieceRequiseResponseDto;
  @ApiProperty({
    type: PieceDossierDto,
    nullable: true,
    description: 'Constat en vigueur, null si non fournie',
  })
  constat: PieceDossierDto | null;
}

export class PiecesDossierResponseDto {
  @ApiProperty() dossierId: string;
  @ApiProperty({ enum: TypeDossierInscription }) typeDossier: TypeDossierInscription;
  @ApiProperty({ enum: StatutDossier }) statutDossier: StatutDossier;
  @ApiProperty({ description: 'Toutes les pièces obligatoires applicables sont constatées' })
  complet: boolean;
  @ApiProperty({ type: [LigneChecklistDto], description: 'Pièces requises applicables, dans l’ordre' })
  pieces: LigneChecklistDto[];
  @ApiProperty({
    type: [PieceDossierDto],
    description: 'Autres constats : pièces retirées, ou pièces qui ne sont plus exigées',
  })
  historique: PieceDossierDto[];
}
