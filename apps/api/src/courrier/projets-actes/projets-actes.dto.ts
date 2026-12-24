import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ActionProjetActe, StatutProjetActe } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsIn,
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
const FORME_CODE = /^[A-Z][A-Z0-9_]*$/;
const MESSAGE_CODE = 'doit être un code (majuscules, chiffres et « _ »)';
/** Champ facultatif qui ne s'efface pas : `null` est refusé. */
const siFourni = ValidateIf((_objet: object, valeur: unknown) => valeur !== undefined);
/** Booléen de requête : « true » / « false ». */
const versBooleen = ({ value }: { value: unknown }) =>
  value === 'true' ? true : value === 'false' ? false : value;

/** Longueur maximale du texte d'un acte (environ 30 pages). */
export const CORPS_MAX = 100_000;

class VersionDto {
  @ApiProperty({ minimum: 1, description: 'Version lue (verrou optimiste)' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  version: number;
}

class MotifDto extends VersionDto {
  @ApiProperty({ maxLength: 1000 })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  motif: string;
}

// ── Modèles ─────────────────────────────────────────────────────────────────

export class CreerModeleActeDto {
  @ApiProperty({ example: 'NOTE_SERVICE_CALENDRIER', description: 'Code unique, immuable' })
  @Matches(FORME_CODE, { message: `code ${MESSAGE_CODE}` })
  @MaxLength(60)
  code: string;

  @ApiProperty({ example: 'NOTE_SERVICE', description: 'Rubrique du chrono (liste configurée)' })
  @Matches(FORME_CODE, { message: `rubrique ${MESSAGE_CODE}` })
  @MaxLength(50)
  rubrique: string;

  @ApiProperty({ maxLength: 200 })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  libelle: string;

  @ApiProperty({
    maxLength: CORPS_MAX,
    description: 'Texte de départ ; « {{objet}} » reprend l’objet du projet',
  })
  @IsString()
  @MinLength(1)
  @MaxLength(CORPS_MAX)
  corps: string;
}

export class ModifierModeleActeDto extends VersionDto {
  @ApiPropertyOptional({ example: 'CIRCULAIRE' })
  @siFourni
  @Matches(FORME_CODE, { message: `rubrique ${MESSAGE_CODE}` })
  @MaxLength(50)
  rubrique?: string;

  @ApiPropertyOptional({ maxLength: 200 })
  @siFourni
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  libelle?: string;

  @ApiPropertyOptional({ maxLength: CORPS_MAX })
  @siFourni
  @IsString()
  @MinLength(1)
  @MaxLength(CORPS_MAX)
  corps?: string;

  @ApiPropertyOptional({ description: 'false : le modèle n’est plus proposé (jamais supprimé)' })
  @siFourni
  @IsBoolean()
  actif?: boolean;
}

export class ListModelesActesQueryDto extends PaginationDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Matches(FORME_CODE, { message: `rubrique ${MESSAGE_CODE}` })
  rubrique?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(versBooleen)
  @IsBoolean()
  actif?: boolean;
}

export class ModeleActeDto {
  @ApiProperty() id: string;
  @ApiProperty() code: string;
  @ApiProperty() rubrique: string;
  @ApiProperty() libelle: string;
  @ApiProperty() corps: string;
  @ApiProperty() actif: boolean;
  @ApiProperty() creeParId: string;
  @ApiProperty() version: number;
  @ApiProperty() createdAt: Date;
  @ApiProperty() updatedAt: Date;
}

export class PaginatedModelesActesResponseDto {
  @ApiProperty({ type: [ModeleActeDto] }) data: ModeleActeDto[];
  @ApiProperty({ type: PaginationMetaDto }) meta: PaginationMetaDto;
}

// ── Projets ─────────────────────────────────────────────────────────────────

/**
 * Nouveau projet. Avec un modèle : la rubrique est celle du modèle et le
 * texte part du sien, sauf `corps` fourni. Sans modèle : rubrique et texte
 * obligatoires.
 */
export class CreerProjetActeDto {
  @ApiPropertyOptional({ format: 'uuid', description: 'Modèle de départ (actif)' })
  @IsOptional()
  @IsUUID()
  modeleId?: string;

  @ApiPropertyOptional({ example: 'NOTE_SERVICE', description: 'Obligatoire sans modèle, refusée avec' })
  @IsOptional()
  @Matches(FORME_CODE, { message: `rubrique ${MESSAGE_CODE}` })
  @MaxLength(50)
  rubrique?: string;

  @ApiProperty({ maxLength: 500 })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  objet: string;

  @ApiPropertyOptional({ maxLength: CORPS_MAX, description: 'Obligatoire sans modèle' })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(CORPS_MAX)
  corps?: string;
}

/** Nouvelle révision : seuls les champs fournis changent, la précédente est conservée. */
export class ReviserProjetActeDto extends VersionDto {
  @ApiPropertyOptional({ example: 'CIRCULAIRE' })
  @siFourni
  @Matches(FORME_CODE, { message: `rubrique ${MESSAGE_CODE}` })
  @MaxLength(50)
  rubrique?: string;

  @ApiPropertyOptional({ maxLength: 500 })
  @siFourni
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  objet?: string;

  @ApiPropertyOptional({ maxLength: CORPS_MAX })
  @siFourni
  @IsString()
  @MinLength(1)
  @MaxLength(CORPS_MAX)
  corps?: string;
}

export class SoumettreProjetActeDto extends VersionDto {}

export class AbandonnerProjetActeDto extends MotifDto {}

export const DECISIONS_PROJET_ACTE = ['SIGNER', 'RENVOYER'] as const;
export type DecisionProjetActe = (typeof DECISIONS_PROJET_ACTE)[number];

export class DeciderProjetActeDto extends VersionDto {
  @ApiProperty({ enum: DECISIONS_PROJET_ACTE })
  @IsIn(DECISIONS_PROJET_ACTE)
  decision: DecisionProjetActe;

  @ApiProperty({
    minimum: 1,
    description: 'Numéro de la révision lue : la signature porte sur ce texte exact (doit être la courante)',
  })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  revision: number;

  @ApiPropertyOptional({ maxLength: 1000, description: 'Obligatoire pour un renvoi' })
  @ValidateIf((dto: DeciderProjetActeDto) => dto.decision === 'RENVOYER' || dto.motif !== undefined)
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  motif?: string;
}

export class ListProjetsActesQueryDto extends PaginationDto {
  @ApiPropertyOptional({ enum: StatutProjetActe })
  @IsOptional()
  @IsEnum(StatutProjetActe)
  statut?: StatutProjetActe;

  @ApiPropertyOptional()
  @IsOptional()
  @Matches(FORME_CODE, { message: `rubrique ${MESSAGE_CODE}` })
  rubrique?: string;

  @ApiPropertyOptional({ maxLength: 100, description: 'Recherche dans l’objet' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  q?: string;
}

export class ProjetActeDto {
  @ApiProperty() id: string;
  @ApiProperty() rubrique: string;
  @ApiProperty() objet: string;
  @ApiProperty({ enum: StatutProjetActe }) statut: StatutProjetActe;
  @ApiProperty({ nullable: true, type: String }) modeleId: string | null;
  @ApiProperty() redacteurId: string;
  @ApiProperty() revisionCourante: number;
  @ApiProperty({ nullable: true, type: Date }) soumisLe: Date | null;
  @ApiProperty({ nullable: true, type: String }) motifRenvoi: string | null;
  @ApiProperty({ nullable: true, type: String }) signeParId: string | null;
  @ApiProperty({ nullable: true, type: Date }) signeLe: Date | null;
  @ApiProperty({ nullable: true, type: String }) empreinteSignee: string | null;
  @ApiProperty({ nullable: true, type: String, description: 'Acte numéroté créé par la signature' })
  courrierId: string | null;
  @ApiProperty({ nullable: true, type: String, description: 'Numéro de l’acte (registre ACTES_DG)' })
  numeroActe: string | null;
  @ApiProperty({ nullable: true, type: Date }) abandonneLe: Date | null;
  @ApiProperty({ nullable: true, type: String }) motifAbandon: string | null;
  @ApiProperty() version: number;
  @ApiProperty() createdAt: Date;
  @ApiProperty() updatedAt: Date;
}

export class RevisionResumeDto {
  @ApiProperty() numero: number;
  @ApiProperty() objet: string;
  @ApiProperty() sha256: string;
  @ApiProperty() auteurId: string;
  @ApiProperty() createdAt: Date;
}

export class RevisionProjetActeDto extends RevisionResumeDto {
  @ApiProperty() rubrique: string;
  @ApiProperty() corps: string;
}

export class HistoriqueProjetActeDto {
  @ApiProperty({ enum: ActionProjetActe }) action: ActionProjetActe;
  @ApiProperty({ enum: StatutProjetActe, nullable: true }) statutAvant: StatutProjetActe | null;
  @ApiProperty({ enum: StatutProjetActe }) statutApres: StatutProjetActe;
  @ApiProperty() revision: number;
  @ApiProperty({ nullable: true, type: String }) motif: string | null;
  @ApiProperty() acteurId: string;
  @ApiProperty() createdAt: Date;
}

export class ProjetActeDetailDto extends ProjetActeDto {
  @ApiProperty({ description: 'Texte de la révision courante' }) corps: string;
  @ApiProperty({ type: [RevisionResumeDto] }) revisions: RevisionResumeDto[];
  @ApiProperty({ type: [HistoriqueProjetActeDto] }) historique: HistoriqueProjetActeDto[];
}

export class PaginatedProjetsActesResponseDto {
  @ApiProperty({ type: [ProjetActeDto] }) data: ProjetActeDto[];
  @ApiProperty({ type: PaginationMetaDto }) meta: PaginationMetaDto;
}
