import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { StatutInstallation } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  IsDateString,
  IsIn,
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
import { DiffusionResponseDto } from '../../../notifications/diffusions/dto/diffusions.dto';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const DATE_SEULE = /^\d{4}-\d{2}-\d{2}$/;
const MESSAGE_DATE = 'dateInstallation doit être une date AAAA-MM-JJ';

export class EtablirInstallationDto {
  @ApiProperty({ format: 'uuid', description: 'Inscription active de l’année universitaire active' })
  @IsUUID()
  inscriptionId: string;

  @ApiPropertyOptional({
    example: '2026-12-10',
    description: 'Date d’installation (défaut : aujourd’hui), pas dans le futur',
  })
  @IsOptional()
  @Matches(DATE_SEULE, { message: MESSAGE_DATE })
  @IsDateString({ strict: true }, { message: MESSAGE_DATE })
  dateInstallation?: string;

  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  observations?: string;
}

export class AnnulerInstallationDto {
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

export const FILTRES_STATUT_INSTALLATION = ['INSTALLE', 'NON_INSTALLE'] as const;
export type FiltreStatutInstallation = (typeof FILTRES_STATUT_INSTALLATION)[number];

export class ListInstallationsQueryDto extends PaginationDto {
  @ApiPropertyOptional({ format: 'uuid', description: 'Année universitaire (défaut : année active)' })
  @IsOptional()
  @IsUUID()
  anneeId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  sectionId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  classeId?: string;

  @ApiPropertyOptional({
    enum: FILTRES_STATUT_INSTALLATION,
    description: 'NON_INSTALLE : l’écart, nominatif',
  })
  @IsOptional()
  @IsIn(FILTRES_STATUT_INSTALLATION)
  statut?: FiltreStatutInstallation;

  @ApiPropertyOptional({ maxLength: 100, description: 'Recherche dans le nom, le prénom ou le matricule' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  q?: string;
}

export class EcartsQueryDto extends PaginationDto {
  @ApiPropertyOptional({ format: 'uuid', description: 'Année universitaire (défaut : année active)' })
  @IsOptional()
  @IsUUID()
  anneeId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  departementId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  sectionId?: string;
}

export class AlerteEcartDto {
  @ApiProperty({ format: 'uuid', description: 'Section dont l’écart est signalé' })
  @IsUUID()
  sectionId: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Année universitaire (défaut : année active)' })
  @IsOptional()
  @IsUUID()
  anneeId?: string;

  @ApiPropertyOptional({ maxLength: 1000, description: 'Précisions ajoutées au message de l’alerte' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  message?: string;
}

export class InstallationDto {
  @ApiProperty() id: string;
  @ApiProperty() inscriptionId: string;
  @ApiProperty({ example: '2026-12-10' }) dateInstallation: string;
  @ApiProperty({ nullable: true, type: String }) observations: string | null;
  @ApiProperty({ enum: StatutInstallation }) statut: StatutInstallation;
  @ApiProperty() etablieParId: string;
  @ApiProperty({ nullable: true, type: String }) motifAnnulation: string | null;
  @ApiProperty({ nullable: true, type: Date }) annuleeLe: Date | null;
  @ApiProperty() version: number;
  @ApiProperty() updatedAt: Date;
}

export class ClasseResumeDto {
  @ApiProperty() id: string;
  @ApiProperty() codeClasse: string;
  @ApiProperty() libelle: string;
}

export class LigneInstallationDto {
  @ApiProperty() inscriptionId: string;
  @ApiProperty() etudiantId: string;
  @ApiProperty() nom: string;
  @ApiProperty() prenom: string;
  @ApiProperty({ nullable: true, type: String }) matricule: string | null;
  @ApiProperty({ type: ClasseResumeDto }) classe: ClasseResumeDto;
  @ApiProperty({ type: InstallationDto, nullable: true, description: 'Absente : étudiant non installé' })
  installation: InstallationDto | null;
}

export class PaginatedInstallationsResponseDto {
  @ApiProperty({ type: [LigneInstallationDto] }) data: LigneInstallationDto[];
  @ApiProperty({ type: PaginationMetaDto }) meta: PaginationMetaDto;
}

export class EffectifsDto {
  @ApiProperty({ description: 'Inscriptions actives de l’année' }) inscrits: number;
  @ApiProperty({ description: 'Parmi elles, étudiants installés' }) installes: number;
  @ApiProperty({ description: 'Inscrits non installés' }) ecart: number;
}

export class LigneEcartDto extends EffectifsDto {
  @ApiProperty({ type: ClasseResumeDto }) classe: ClasseResumeDto;
  @ApiProperty() filiere: { id: string; code: string };
  @ApiProperty({ nullable: true, description: 'Absente : filière sans section' })
  section: { id: string; libelle: string } | null;
}

export class EcartsResponseDto {
  @ApiProperty() annee: { id: string; libelle: string };
  @ApiProperty({ type: EffectifsDto, description: 'Totaux sur tout le périmètre filtré' })
  totaux: EffectifsDto;
  @ApiProperty({ type: [LigneEcartDto] }) data: LigneEcartDto[];
  @ApiProperty({ type: PaginationMetaDto }) meta: PaginationMetaDto;
}

export class AlerteEcartResponseDto extends EffectifsDto {
  @ApiProperty({ type: [DiffusionResponseDto], description: 'Une diffusion par rôle destinataire' })
  diffusions: DiffusionResponseDto[];
}
