import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ActionAuthentificationDiplome,
  ResultatAuthentification,
  StatutAuthentification,
  StatutDiplome,
} from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { PaginationDto, PaginationMetaDto } from '../../../common/dto/pagination.dto';
import { CHAMPS_COMPARES, type ChampCompare } from '../comparaison';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const majuscules = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toUpperCase() : value;

/** Demande d'un tiers, avec ce qui est lu sur le diplôme présenté. */
export class CreerAuthentificationDto {
  @ApiProperty({ maxLength: 200, example: 'Direction des ressources humaines, société X' })
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  demandeur: string;

  @ApiPropertyOptional({ maxLength: 200, description: 'Adresse, téléphone ou courriel de réponse' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  contactDemandeur?: string;

  @ApiPropertyOptional({ maxLength: 100, description: 'Référence de la lettre de demande' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  referenceDemande?: string;

  @ApiPropertyOptional({ maxLength: 60, example: 'DIP-2026-00042', description: 'Numéro lu sur le diplôme' })
  @IsOptional()
  @Transform(majuscules)
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  numero?: string;

  @ApiProperty({ maxLength: 100, description: 'Nom lu sur le diplôme' })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  nom: string;

  @ApiProperty({ maxLength: 100, description: 'Prénom lu sur le diplôme' })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  prenom: string;

  @ApiPropertyOptional({ example: '2002-03-04', description: 'Date de naissance lue (AAAA-MM-JJ)' })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'La date de naissance doit être au format AAAA-MM-JJ' })
  @IsISO8601({ strict: true }, { message: 'Date de naissance invalide' })
  dateNaissance?: string;

  @ApiProperty({ maxLength: 300, description: 'Intitulé lu sur le diplôme' })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(300)
  intitule: string;

  @ApiPropertyOptional({ maxLength: 100 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  mention?: string;

  @ApiPropertyOptional({ maxLength: 50, example: '2025-2026', description: 'Année lue sur le diplôme' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(50)
  anneeUniversitaire?: string;
}

export class VersionAuthentificationDto {
  @ApiProperty({ minimum: 1, description: 'Version lue (verrou optimiste)' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  version: number;
}

export class JoindreScanDto extends VersionAuthentificationDto {
  @ApiProperty({
    format: 'uuid',
    description:
      'Fichier déposé par POST /fichiers avec entity=DemandeAuthentification et entityId=identifiant de la demande',
  })
  @IsUUID()
  fichierId: string;
}

export class ComparaisonQueryDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Diplôme délivré à comparer ; à défaut, celui dont le numéro est lu sur le diplôme présenté',
  })
  @IsOptional()
  @IsUUID()
  diplomeId?: string;
}

export class ConclureAuthentificationDto extends VersionAuthentificationDto {
  @ApiProperty({ enum: ResultatAuthentification })
  @Transform(majuscules)
  @IsEnum(ResultatAuthentification)
  resultat: ResultatAuthentification;

  @ApiPropertyOptional({ format: 'uuid', description: 'Diplôme délivré retenu pour la comparaison' })
  @IsOptional()
  @IsUUID()
  diplomeId?: string;

  @ApiPropertyOptional({
    maxLength: 200,
    description: 'Référence au registre papier, pour un diplôme antérieur à la plateforme',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  referenceArchive?: string;

  @ApiPropertyOptional({
    maxLength: 2000,
    description: 'Constat motivé : obligatoire sauf pour un diplôme authentique sans écart',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(3)
  @MaxLength(2000)
  motif?: string;
}

export class ClasserAuthentificationDto extends VersionAuthentificationDto {
  @ApiProperty({ maxLength: 2000, description: 'Motif (demande retirée, illisible, diplôme annulé…)' })
  @Transform(trim)
  @IsString()
  @MinLength(3)
  @MaxLength(2000)
  motif: string;
}

export class ListAuthentificationsQueryDto extends PaginationDto {
  @ApiPropertyOptional({ enum: StatutAuthentification })
  @IsOptional()
  @IsEnum(StatutAuthentification)
  statut?: StatutAuthentification;

  @ApiPropertyOptional({ enum: ResultatAuthentification })
  @IsOptional()
  @IsEnum(ResultatAuthentification)
  resultat?: ResultatAuthentification;

  @ApiPropertyOptional({ description: 'Recherche dans le demandeur, le nom, le prénom et le numéro lus' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  q?: string;
}

export class AuthentificationDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() demandeur: string;
  @ApiProperty({ nullable: true, type: String }) numero: string | null;
  @ApiProperty() nom: string;
  @ApiProperty() prenom: string;
  @ApiProperty({ enum: StatutAuthentification }) statut: StatutAuthentification;
  @ApiProperty({ enum: ResultatAuthentification, nullable: true })
  resultat: ResultatAuthentification | null;
  @ApiProperty({ nullable: true, type: Date }) closeLe: Date | null;
  @ApiProperty() version: number;
  @ApiProperty() createdAt: Date;
}

export class EcartChampDto {
  @ApiProperty({ enum: CHAMPS_COMPARES }) champ: ChampCompare;
  @ApiProperty({ nullable: true, type: String }) presente: string | null;
  @ApiProperty({ nullable: true, type: String }) delivre: string | null;
  @ApiProperty({ nullable: true, type: Boolean, description: 'null : valeur non relevée' })
  concorde: boolean | null;
}

/** Comparaison avec un diplôme de la plateforme ; figée à la conclusion. */
export class ResultatComparaisonDto {
  @ApiProperty({ format: 'uuid' }) diplomeId: string;
  @ApiProperty({ nullable: true, type: String }) numero: string | null;
  @ApiProperty({ enum: StatutDiplome }) statutDiplome: StatutDiplome;
  @ApiProperty({ nullable: true, type: Date, description: 'Diplôme annulé ou document révoqué' })
  revoqueLe: Date | null;
  @ApiProperty({ type: [EcartChampDto] }) champs: EcartChampDto[];
  @ApiProperty({
    nullable: true,
    type: Boolean,
    description:
      'Scan joint identique, octet pour octet, au PDF archivé. Faux est normal pour la numérisation ' +
      'd’un original papier ; null sans scan ou sans PDF archivé.',
  })
  fichierIdentique: boolean | null;
}

export class CandidatDiplomeDto {
  @ApiProperty({ format: 'uuid' }) diplomeId: string;
  @ApiProperty({ nullable: true, type: String }) numero: string | null;
  @ApiProperty() nom: string;
  @ApiProperty() prenom: string;
  @ApiProperty() intitule: string;
  @ApiProperty() anneeLibelle: string;
}

export class ComparaisonAuthentificationDto {
  @ApiProperty({ type: ResultatComparaisonDto, nullable: true })
  comparaison: ResultatComparaisonDto | null;
  @ApiProperty({
    type: [CandidatDiplomeDto],
    description: 'Sans diplôme trouvé : diplômes signés d’étudiants de même nom (10 au plus)',
  })
  candidats: CandidatDiplomeDto[];
}

export class EntreeJournalAuthentificationDto {
  @ApiProperty({ enum: ActionAuthentificationDiplome }) action: ActionAuthentificationDiplome;
  @ApiProperty({ nullable: true, type: String }) motif: string | null;
  @ApiProperty({ format: 'uuid' }) acteurId: string;
  @ApiProperty() createdAt: Date;
}

export class AuthentificationDetailDto extends AuthentificationDto {
  @ApiProperty({ nullable: true, type: String }) contactDemandeur: string | null;
  @ApiProperty({ nullable: true, type: String }) referenceDemande: string | null;
  @ApiProperty({ nullable: true, type: String, example: '2002-03-04' }) dateNaissance: string | null;
  @ApiProperty() intitule: string;
  @ApiProperty({ nullable: true, type: String }) mention: string | null;
  @ApiProperty({ nullable: true, type: String }) anneeUniversitaire: string | null;
  @ApiProperty({
    nullable: true,
    type: String,
    format: 'uuid',
    description: 'Scan du diplôme présenté (GET /fichiers/:id/contenu)',
  })
  fichierId: string | null;
  @ApiProperty({ nullable: true, type: String, format: 'uuid' }) diplomeId: string | null;
  @ApiProperty({ nullable: true, type: String }) referenceArchive: string | null;
  @ApiProperty({ nullable: true, type: String }) motif: string | null;
  @ApiProperty({
    type: ResultatComparaisonDto,
    nullable: true,
    description: 'Comparaison figée à la conclusion',
  })
  comparaison: ResultatComparaisonDto | null;
  @ApiProperty({ type: [EntreeJournalAuthentificationDto] }) journal: EntreeJournalAuthentificationDto[];
}

export class PaginatedAuthentificationsResponseDto {
  @ApiProperty({ type: [AuthentificationDto] }) data: AuthentificationDto[];
  @ApiProperty({ type: PaginationMetaDto }) meta: PaginationMetaDto;
}
