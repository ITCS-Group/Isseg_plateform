import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PublicDiffusion, TypeCibleDiffusion } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsBoolean, IsEnum, IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { PaginationDto, PaginationMetaDto } from '../../../common/dto/pagination.dto';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class EmettreDiffusionDto {
  @ApiProperty({
    enum: TypeCibleDiffusion,
    description: 'Groupe visé : un rôle, un département ou une section',
  })
  @IsEnum(TypeCibleDiffusion)
  typeCible: TypeCibleDiffusion;

  @ApiProperty({
    example: 'ENSEIGNANT',
    description: 'Nom du rôle (ROLE), ou identifiant du département ou de la section',
  })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  cible: string;

  @ApiPropertyOptional({
    enum: PublicDiffusion,
    description: 'Obligatoire pour un département ou une section ; interdit pour un rôle',
  })
  @IsOptional()
  @IsEnum(PublicDiffusion)
  publicCible?: PublicDiffusion;

  @ApiProperty({ example: 'Réunion du conseil de département', maxLength: 200 })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  titre: string;

  @ApiProperty({ maxLength: 2000 })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  message: string;

  @ApiPropertyOptional({
    example: '/departements/actes/42',
    description: "Chemin relatif de l'application web",
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  lien?: string;

  @ApiPropertyOptional({
    default: true,
    description: 'Accusé de prise de connaissance demandé (défaut : oui)',
  })
  @IsOptional()
  // Valeur brute du corps : la conversion implicite ferait de « oui » un `true`.
  @Transform(({ obj }: { obj: Record<string, unknown> }) => obj.requiertAccuse)
  @IsBoolean()
  requiertAccuse?: boolean;
}

export class ListDiffusionsQueryDto extends PaginationDto {}

export class ListCiblesQueryDto extends PaginationDto {
  @ApiProperty({ enum: TypeCibleDiffusion })
  @IsEnum(TypeCibleDiffusion)
  typeCible: TypeCibleDiffusion;
}

export class CibleDiffusionDto {
  @ApiProperty({ description: 'Valeur de `cible` à l’envoi : nom du rôle ou identifiant' }) ref: string;
  @ApiProperty() libelle: string;
  @ApiProperty({ nullable: true, type: String, description: 'Département d’une section' })
  departement: string | null;
}

export class PaginatedCiblesResponseDto {
  @ApiProperty({ type: [CibleDiffusionDto] }) data: CibleDiffusionDto[];
  @ApiProperty({ type: PaginationMetaDto }) meta: PaginationMetaDto;
}

export const STATUTS_ACCUSE = ['ACCUSE', 'NON_ACCUSE', 'LU', 'NON_LU'] as const;
export type StatutAccuse = (typeof STATUTS_ACCUSE)[number];

export class ListAccusesQueryDto extends PaginationDto {
  @ApiPropertyOptional({ enum: STATUTS_ACCUSE, description: 'Filtrer les destinataires par état' })
  @IsOptional()
  @IsIn(STATUTS_ACCUSE)
  statut?: StatutAccuse;
}

export class CompteursDiffusionDto {
  @ApiProperty() destinataires: number;
  @ApiProperty() lues: number;
  @ApiProperty() accusees: number;
}

export class DiffusionResponseDto {
  @ApiProperty() id: string;
  @ApiProperty({ enum: TypeCibleDiffusion }) typeCible: TypeCibleDiffusion;
  @ApiProperty() cibleRef: string;
  @ApiProperty({ description: "Libellé de la cible au moment de l'envoi" }) cibleLibelle: string;
  @ApiProperty({ enum: PublicDiffusion, nullable: true }) publicCible: PublicDiffusion | null;
  @ApiProperty() titre: string;
  @ApiProperty() message: string;
  @ApiProperty({ nullable: true, type: String }) lien: string | null;
  @ApiProperty() requiertAccuse: boolean;
  @ApiProperty() emetteurId: string;
  @ApiProperty() createdAt: Date;
  @ApiProperty({ type: CompteursDiffusionDto }) compteurs: CompteursDiffusionDto;
}

export class PaginatedDiffusionsResponseDto {
  @ApiProperty({ type: [DiffusionResponseDto] }) data: DiffusionResponseDto[];
  @ApiProperty({ type: PaginationMetaDto }) meta: PaginationMetaDto;
}

export class AccuseDestinataireDto {
  @ApiProperty() notificationId: string;
  @ApiProperty() destinataireId: string;
  @ApiProperty() nom: string;
  @ApiProperty() prenom: string;
  @ApiProperty({ nullable: true, type: Date }) lueLe: Date | null;
  @ApiProperty({ nullable: true, type: Date }) accuseLe: Date | null;
}

export class PaginatedAccusesResponseDto {
  @ApiProperty({ type: [AccuseDestinataireDto] }) data: AccuseDestinataireDto[];
  @ApiProperty({ type: PaginationMetaDto }) meta: PaginationMetaDto;
}
