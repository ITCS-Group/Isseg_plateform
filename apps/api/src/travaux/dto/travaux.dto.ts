import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  CorpsMetierTravaux,
  StatutDemandeTravaux,
  StatutDevisTravaux,
  TypePieceTravaux,
} from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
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
  ValidateNested,
} from 'class-validator';
import { PaginationDto, PaginationMetaDto } from '../../common/dto/pagination.dto';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
/** Montants et quantités en texte décimal (pas de flottant) : deux décimales au plus. */
const DECIMAL = /^\d{1,12}(\.\d{1,2})?$/;
const MESSAGE_DECIMAL = 'nombre positif attendu en texte, deux décimales au plus (ex. "12.50")';

class Versionne {
  @ApiProperty({ minimum: 1, description: 'Version lue (verrou optimiste)' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  version: number;
}

export class SignalerTravauxDto {
  @ApiPropertyOptional({ format: 'uuid', description: 'Local concerné (référentiel des locaux)' })
  @IsOptional()
  @IsUUID()
  localId?: string;

  @ApiPropertyOptional({ maxLength: 200, description: 'Emplacement libre, obligatoire sans local' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  emplacement?: string;

  @ApiProperty({ enum: CorpsMetierTravaux })
  @IsEnum(CorpsMetierTravaux)
  corpsMetier: CorpsMetierTravaux;

  @ApiProperty({ maxLength: 2000 })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  description: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  // Valeur brute : la conversion implicite ferait de « oui » un `true`.
  @Transform(({ obj }: { obj: Record<string, unknown> }) => obj.urgent)
  @IsBoolean()
  urgent?: boolean;

  @ApiPropertyOptional({
    maxLength: 200,
    description: 'Personne signalante quand la saisie est faite pour elle (appel reçu par l’accueil)',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  signalantExterne?: string;
}

export class ConstaterTravauxDto extends Versionne {
  @ApiProperty({ maxLength: 2000 })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  constat: string;
}

export class LigneDevisDto {
  @ApiProperty({ maxLength: 300, example: 'Robinet mélangeur' })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(300)
  libelle: string;

  @ApiProperty({ example: '2', description: 'Quantité (texte décimal)' })
  // Valeur brute : la conversion implicite ferait passer le nombre 2 pour « 2 ».
  @Transform(({ obj }: { obj: LigneDevisDto }) => obj.quantite)
  @IsString()
  @Matches(DECIMAL, { message: `quantite : ${MESSAGE_DECIMAL}` })
  quantite: string;

  @ApiProperty({ example: '85000', description: 'Prix unitaire en GNF (texte décimal)' })
  @Transform(({ obj }: { obj: LigneDevisDto }) => obj.prixUnitaire)
  @IsString()
  @Matches(DECIMAL, { message: `prixUnitaire : ${MESSAGE_DECIMAL}` })
  prixUnitaire: string;
}

export class SoumettreDevisDto extends Versionne {
  @ApiProperty({ type: [LigneDevisDto], minItems: 1, maxItems: 100 })
  @ValidateNested({ each: true })
  @Type(() => LigneDevisDto)
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  lignes: LigneDevisDto[];
}

export class DeciderDevisDto extends Versionne {
  @ApiProperty({ enum: ['VALIDE', 'REFUSE'] })
  @IsIn(['VALIDE', 'REFUSE'])
  decision: 'VALIDE' | 'REFUSE';

  @ApiPropertyOptional({ maxLength: 500, description: 'Obligatoire pour un refus' })
  @ValidateIf((o: DeciderDevisDto) => o.decision === 'REFUSE' || o.motif !== undefined)
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  motif?: string;
}

export class DemarrerTravauxDto extends Versionne {
  @ApiProperty({ type: [String], example: ['M. Bah (électricien)'], description: 'Ouvriers affectés' })
  @Transform(({ value }: { value: unknown }) =>
    Array.isArray(value) ? value.map((v) => (typeof v === 'string' ? v.trim() : v)) : value,
  )
  @IsString({ each: true })
  @MinLength(1, { each: true })
  @MaxLength(120, { each: true })
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  ouvriers: string[];
}

export class RapportTravauxDto extends Versionne {
  @ApiProperty({ maxLength: 4000, description: 'Rapport d’intervention (obligatoire)' })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(4000)
  rapport: string;
}

export class CloturerTravauxDto extends Versionne {}

export class AnnulerTravauxDto extends Versionne {
  @ApiProperty({ maxLength: 500 })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  motif: string;
}

export class AjouterPieceTravauxDto {
  @ApiProperty({
    format: 'uuid',
    description:
      'Fichier déposé par vous (POST /fichiers) avec entity=DemandeTravaux et entityId=identifiant',
  })
  @IsUUID()
  fichierId: string;

  @ApiProperty({ enum: TypePieceTravaux })
  @IsEnum(TypePieceTravaux)
  type: TypePieceTravaux;
}

export class ListDemandesTravauxQueryDto extends PaginationDto {
  @ApiPropertyOptional({ enum: StatutDemandeTravaux })
  @IsOptional()
  @IsEnum(StatutDemandeTravaux)
  statut?: StatutDemandeTravaux;

  @ApiPropertyOptional({ format: 'uuid', description: 'Registre des interventions d’un local' })
  @IsOptional()
  @IsUUID()
  localId?: string;

  @ApiPropertyOptional({ enum: CorpsMetierTravaux })
  @IsOptional()
  @IsEnum(CorpsMetierTravaux)
  corpsMetier?: CorpsMetierTravaux;

  @ApiPropertyOptional({ description: 'Urgentes seulement (true) ou non urgentes (false)' })
  @IsOptional()
  @IsIn(['true', 'false'])
  urgent?: 'true' | 'false';
}

export class LocalResumeDto {
  @ApiProperty() id: string;
  @ApiProperty() code: string;
  @ApiProperty() libelle: string;
  @ApiProperty() batiment: string;
}

/** Auteur d'une action : nom et prénom seulement, sans adresse ni rôle. */
export class ActeurTravauxDto {
  @ApiProperty() nom: string;
  @ApiProperty() prenom: string;
}

export class DemandeTravauxDto {
  @ApiProperty() id: string;
  @ApiProperty({ type: LocalResumeDto, nullable: true }) local: LocalResumeDto | null;
  @ApiProperty({ nullable: true, type: String }) emplacement: string | null;
  @ApiProperty({ enum: CorpsMetierTravaux }) corpsMetier: CorpsMetierTravaux;
  @ApiProperty() description: string;
  @ApiProperty() urgent: boolean;
  @ApiProperty({ enum: StatutDemandeTravaux }) statut: StatutDemandeTravaux;
  @ApiProperty() signaleParId: string;
  @ApiProperty({ type: ActeurTravauxDto }) signalePar: ActeurTravauxDto;
  @ApiProperty({ nullable: true, type: String }) signalantExterne: string | null;
  @ApiProperty({ nullable: true, type: String }) constat: string | null;
  @ApiProperty({ nullable: true, type: Date }) constateLe: Date | null;
  @ApiProperty({ nullable: true, type: ActeurTravauxDto }) constatePar: ActeurTravauxDto | null;
  @ApiProperty({ type: [String] }) ouvriers: string[];
  @ApiProperty({ nullable: true, type: Date }) executionLe: Date | null;
  @ApiProperty({ nullable: true, type: String }) rapport: string | null;
  @ApiProperty({ nullable: true, type: Date }) termineLe: Date | null;
  @ApiProperty({ nullable: true, type: Date }) clotureLe: Date | null;
  @ApiProperty({ nullable: true, type: ActeurTravauxDto }) cloturePar: ActeurTravauxDto | null;
  @ApiProperty({ nullable: true, type: String }) motifAnnulation: string | null;
  @ApiProperty() version: number;
  @ApiProperty() createdAt: Date;
}

export class LigneDevisResponseDto {
  @ApiProperty() ordre: number;
  @ApiProperty() libelle: string;
  @ApiProperty({ example: '2.00' }) quantite: string;
  @ApiProperty({ example: '85000.00' }) prixUnitaire: string;
  @ApiProperty({ example: '170000.00' }) montant: string;
}

export class DevisTravauxDto {
  @ApiProperty() id: string;
  @ApiProperty() rang: number;
  @ApiProperty({ enum: StatutDevisTravaux }) statut: StatutDevisTravaux;
  @ApiProperty({ example: '170000.00' }) montantTotal: string;
  @ApiProperty() etabliParId: string;
  @ApiProperty({ type: ActeurTravauxDto }) etabliPar: ActeurTravauxDto;
  @ApiProperty() soumisLe: Date;
  @ApiProperty({ description: 'Validé sans la DAF (montant sous le seuil configuré)' })
  dispenseSeuil: boolean;
  @ApiProperty({ nullable: true, type: String }) decideParId: string | null;
  @ApiProperty({ nullable: true, type: ActeurTravauxDto }) decidePar: ActeurTravauxDto | null;
  @ApiProperty({ nullable: true, type: Date }) decideLe: Date | null;
  @ApiProperty({ nullable: true, type: String }) motifRefus: string | null;
  @ApiProperty({ type: [LigneDevisResponseDto] }) lignes: LigneDevisResponseDto[];
}

export class PieceTravauxDto {
  @ApiProperty() fichierId: string;
  @ApiProperty({ enum: TypePieceTravaux }) type: TypePieceTravaux;
  @ApiProperty() nomOriginal: string;
  @ApiProperty() typeMime: string;
  @ApiProperty() taille: number;
  @ApiProperty() sha256: string;
  @ApiProperty() ajouteParId: string;
  @ApiProperty() ajouteLe: Date;
}

export class DemandeTravauxDetailDto extends DemandeTravauxDto {
  @ApiProperty({ type: [DevisTravauxDto], description: 'Vide pour le seul signalant' })
  devis: DevisTravauxDto[];
  @ApiProperty({ type: [PieceTravauxDto], description: 'Photos seulement pour le seul signalant' })
  pieces: PieceTravauxDto[];
}

export class PaginatedDemandesTravauxDto {
  @ApiProperty({ type: [DemandeTravauxDto] }) data: DemandeTravauxDto[];
  @ApiProperty({ type: PaginationMetaDto }) meta: PaginationMetaDto;
}

export class DevisAValiderDto extends DevisTravauxDto {
  @ApiProperty({ type: DemandeTravauxDto }) demande: DemandeTravauxDto;
}

export class PaginatedDevisAValiderDto {
  @ApiProperty({ type: [DevisAValiderDto] }) data: DevisAValiderDto[];
  @ApiProperty({ type: PaginationMetaDto }) meta: PaginationMetaDto;
}
