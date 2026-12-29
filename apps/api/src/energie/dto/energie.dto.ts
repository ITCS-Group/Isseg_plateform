import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { TypeReleveCarburant } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsISO8601,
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
const majuscules = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toUpperCase() : value;
/**
 * Valeur brute : la conversion implicite ferait de « oui » un `true` et du
 * nombre 500 la chaîne « 500 ».
 */
const brut =
  (champ: string) =>
  ({ obj }: { obj: Record<string, unknown> }) =>
    obj[champ];

/** Volumes et montants en texte décimal (pas de flottant) : deux décimales au plus. */
const DECIMAL = /^\d{1,10}(\.\d{1,2})?$/;
const MESSAGE_DECIMAL = 'nombre positif attendu en texte, deux décimales au plus (ex. "120.50")';
const FORME_CODE = /^[A-Z0-9][A-Z0-9_-]{0,29}$/;
const MESSAGE_DATE = 'Date ISO 8601 attendue (ex. 2026-12-24T08:30:00Z)';

class Versionne {
  @ApiProperty({ minimum: 1, description: 'Version lue (verrou optimiste)' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  version: number;
}

class Motive {
  @ApiProperty({ maxLength: 500 })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  motif: string;
}

// ── Groupes électrogènes ─────────────────────────────────────────────────────

export class CreerGroupeElectrogeneDto {
  @ApiProperty({ example: 'GE-01', description: 'Code unique, converti en majuscules' })
  @Transform(majuscules)
  @IsString()
  @Matches(FORME_CODE, { message: 'code : lettres, chiffres, « - » ou « _ », 30 caractères au plus' })
  code: string;

  @ApiProperty({ maxLength: 200, example: 'Groupe du bâtiment administratif' })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  libelle: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Local où le groupe est installé (B-08)' })
  @IsOptional()
  @IsUUID()
  localId?: string;

  @ApiProperty({ example: '500', description: 'Capacité du réservoir, en litres' })
  @Transform(brut('capaciteLitres'))
  @IsString()
  @Matches(DECIMAL, { message: `capaciteLitres : ${MESSAGE_DECIMAL}` })
  capaciteLitres: string;

  @ApiPropertyOptional({
    example: '100',
    description: 'Seuil d’alerte propre, en litres ; absent : pourcentage de la configuration',
  })
  @IsOptional()
  @Transform(brut('seuilAlerteLitres'))
  @IsString()
  @Matches(DECIMAL, { message: `seuilAlerteLitres : ${MESSAGE_DECIMAL}` })
  seuilAlerteLitres?: string;
}

export class ModifierGroupeElectrogeneDto extends Versionne {
  @ApiPropertyOptional({ maxLength: 200 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  libelle?: string;

  @ApiPropertyOptional({ format: 'uuid', nullable: true, description: 'null : plus rattaché à un local' })
  @IsOptional()
  @ValidateIf((_o, v) => v !== null)
  @IsUUID()
  localId?: string | null;

  @ApiPropertyOptional({ example: '500' })
  @IsOptional()
  @Transform(brut('capaciteLitres'))
  @IsString()
  @Matches(DECIMAL, { message: `capaciteLitres : ${MESSAGE_DECIMAL}` })
  capaciteLitres?: string;

  @ApiPropertyOptional({ example: '100', nullable: true, description: 'null : seuil de la configuration' })
  @IsOptional()
  @ValidateIf((_o, v) => v !== null)
  @Transform(brut('seuilAlerteLitres'))
  @IsString()
  @Matches(DECIMAL, { message: `seuilAlerteLitres : ${MESSAGE_DECIMAL}` })
  seuilAlerteLitres?: string | null;

  @ApiPropertyOptional({ description: 'false : groupe hors service ou retiré (aucune alerte)' })
  @IsOptional()
  @Transform(brut('actif'))
  @IsBoolean()
  actif?: boolean;
}

export class ListGroupesElectrogenesQueryDto extends PaginationDto {
  @ApiPropertyOptional({ enum: ['true', 'false'] })
  @IsOptional()
  @IsIn(['true', 'false'])
  actif?: 'true' | 'false';

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  localId?: string;
}

export class LocalResumeDto {
  @ApiProperty() id: string;
  @ApiProperty() code: string;
  @ApiProperty() libelle: string;
  @ApiProperty() batiment: string;
}

export class GroupeElectrogeneDto {
  @ApiProperty() id: string;
  @ApiProperty() code: string;
  @ApiProperty() libelle: string;
  @ApiProperty({ type: LocalResumeDto, nullable: true }) local: LocalResumeDto | null;
  @ApiProperty({ example: '500.00' }) capaciteLitres: string;
  @ApiProperty({ nullable: true, type: String }) seuilAlerteLitres: string | null;
  @ApiProperty({ example: '125.00', description: 'Seuil appliqué (propre ou pourcentage)' })
  seuilEffectifLitres: string;
  @ApiProperty({ nullable: true, type: String, description: 'Niveau du dernier relevé en vigueur' })
  niveauActuelLitres: string | null;
  @ApiProperty({ nullable: true, type: Date }) dernierReleveLe: Date | null;
  @ApiProperty({ description: 'Niveau sous le seuil, alerte envoyée' }) alerteActive: boolean;
  @ApiProperty() actif: boolean;
  @ApiProperty() version: number;
}

export class PaginatedGroupesElectrogenesDto {
  @ApiProperty({ type: [GroupeElectrogeneDto] }) data: GroupeElectrogeneDto[];
  @ApiProperty({ type: PaginationMetaDto }) meta: PaginationMetaDto;
}

// ── Relevés de carburant ─────────────────────────────────────────────────────

export class SaisirReleveCarburantDto {
  @ApiProperty({ enum: TypeReleveCarburant })
  @IsEnum(TypeReleveCarburant)
  type: TypeReleveCarburant;

  @ApiProperty({ example: '2026-12-24T08:30:00Z', description: 'Moment du relevé, jamais dans le futur' })
  @IsISO8601({ strict: true }, { message: MESSAGE_DATE })
  releveLe: string;

  @ApiProperty({ example: '320', description: 'Niveau constaté (après le plein pour une livraison)' })
  @Transform(brut('niveauLitres'))
  @IsString()
  @Matches(DECIMAL, { message: `niveauLitres : ${MESSAGE_DECIMAL}` })
  niveauLitres: string;

  @ApiPropertyOptional({ example: '200', description: 'Quantité livrée : obligatoire pour une livraison' })
  @ValidateIf(
    (o: SaisirReleveCarburantDto) =>
      o.type === TypeReleveCarburant.APPROVISIONNEMENT || o.quantiteLitres !== undefined,
  )
  @Transform(brut('quantiteLitres'))
  @IsString()
  @Matches(DECIMAL, { message: `quantiteLitres : ${MESSAGE_DECIMAL}` })
  quantiteLitres?: string;

  @ApiPropertyOptional({ example: '2400000', description: 'Montant payé (GNF), livraison seulement' })
  @IsOptional()
  @Transform(brut('montant'))
  @IsString()
  @Matches(DECIMAL, { message: `montant : ${MESSAGE_DECIMAL}` })
  montant?: string;

  @ApiPropertyOptional({ maxLength: 200, description: 'Fournisseur, livraison seulement' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  fournisseur?: string;

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  observations?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Clé d’idempotence : renvoyer la même clé rejoue la saisie sans doublon',
  })
  @IsOptional()
  @IsUUID()
  cleIdempotence?: string;
}

export class AnnulerReleveCarburantDto extends Motive {}

export class ListRelevesCarburantQueryDto extends PaginationDto {
  @ApiPropertyOptional({ example: '2026-12-01T00:00:00Z' })
  @IsOptional()
  @IsISO8601({ strict: true }, { message: MESSAGE_DATE })
  du?: string;

  @ApiPropertyOptional({ example: '2026-12-31T23:59:59Z' })
  @IsOptional()
  @IsISO8601({ strict: true }, { message: MESSAGE_DATE })
  au?: string;

  @ApiPropertyOptional({ enum: TypeReleveCarburant })
  @IsOptional()
  @IsEnum(TypeReleveCarburant)
  type?: TypeReleveCarburant;

  @ApiPropertyOptional({ enum: ['true', 'false'], description: 'Inclure les relevés annulés (défaut false)' })
  @IsOptional()
  @IsIn(['true', 'false'])
  inclureAnnules?: 'true' | 'false';
}

export class ReleveCarburantDto {
  @ApiProperty() id: string;
  @ApiProperty() groupeId: string;
  @ApiProperty({ enum: TypeReleveCarburant }) type: TypeReleveCarburant;
  @ApiProperty() releveLe: Date;
  @ApiProperty({ example: '320.00' }) niveauLitres: string;
  @ApiProperty({ nullable: true, type: String }) quantiteLitres: string | null;
  @ApiProperty({ nullable: true, type: String }) montant: string | null;
  @ApiProperty({ nullable: true, type: String }) fournisseur: string | null;
  @ApiProperty({ nullable: true, type: String }) observations: string | null;
  @ApiProperty() saisiParId: string;
  @ApiProperty({ nullable: true, type: Date }) annuleLe: Date | null;
  @ApiProperty({ nullable: true, type: String }) motifAnnulation: string | null;
  @ApiProperty() createdAt: Date;
}

export class PaginatedRelevesCarburantDto {
  @ApiProperty({ type: [ReleveCarburantDto] }) data: ReleveCarburantDto[];
  @ApiProperty({ type: PaginationMetaDto }) meta: PaginationMetaDto;
}

export class ReleveEtGroupeDto {
  @ApiProperty({ type: ReleveCarburantDto }) releve: ReleveCarburantDto;
  @ApiProperty({ type: GroupeElectrogeneDto, description: 'Groupe après le relevé (niveau, alerte)' })
  groupe: GroupeElectrogeneDto;
}

// ── Bilan ────────────────────────────────────────────────────────────────────

export class BilanEnergieQueryDto {
  @ApiProperty({ example: '2026-12-01T00:00:00Z' })
  @IsISO8601({ strict: true }, { message: MESSAGE_DATE })
  du: string;

  @ApiProperty({ example: '2026-12-31T23:59:59Z' })
  @IsISO8601({ strict: true }, { message: MESSAGE_DATE })
  au: string;
}

export class BilanApprovisionnementsDto {
  @ApiProperty() nombre: number;
  @ApiProperty({ example: '400.00' }) litres: string;
  @ApiProperty({ example: '4800000.00', description: 'Somme des montants connus' }) montant: string;
}

export class BilanCoupuresDto {
  @ApiProperty() nombre: number;
  @ApiProperty({ description: 'Coupures commencées dans la période et non terminées' }) enCours: number;
  @ApiProperty({ description: 'Durée cumulée des coupures terminées' }) dureeTotaleMinutes: number;
  @ApiProperty() avecGroupeDemarre: number;
}

export class BilanEnergieDto {
  @ApiProperty() groupeId: string;
  @ApiProperty() du: Date;
  @ApiProperty() au: Date;
  @ApiProperty({ description: 'Relevés en vigueur de la période' }) nombreReleves: number;
  @ApiProperty({ nullable: true, type: String }) niveauDebutLitres: string | null;
  @ApiProperty({ nullable: true, type: String }) niveauFinLitres: string | null;
  @ApiProperty({
    nullable: true,
    type: String,
    description:
      'Consommation estimée : premier niveau + livraisons suivantes − dernier niveau (deux relevés au moins)',
  })
  consommationLitres: string | null;
  @ApiProperty({ type: BilanApprovisionnementsDto }) approvisionnements: BilanApprovisionnementsDto;
  @ApiProperty({ type: BilanCoupuresDto, description: 'Coupures rattachées à ce groupe' })
  coupures: BilanCoupuresDto;
}

// ── Coupures de courant ──────────────────────────────────────────────────────

export class DeclarerCoupureDto {
  @ApiProperty({ example: '2026-12-24T13:05:00Z', description: 'Début, jamais dans le futur' })
  @IsISO8601({ strict: true }, { message: MESSAGE_DATE })
  debut: string;

  @ApiPropertyOptional({
    example: '2026-12-24T15:20:00Z',
    description: 'Fin, si la coupure est déjà terminée',
  })
  @IsOptional()
  @IsISO8601({ strict: true }, { message: MESSAGE_DATE })
  fin?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Groupe démarré, ou qui n’a pas pu l’être' })
  @IsOptional()
  @IsUUID()
  groupeId?: string;

  @ApiProperty({ description: 'Le groupe a-t-il été démarré ? (vrai exige groupeId)' })
  @Transform(brut('groupeDemarre'))
  @IsBoolean()
  groupeDemarre: boolean;

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  observations?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Clé d’idempotence : renvoyer la même clé rejoue la saisie sans doublon',
  })
  @IsOptional()
  @IsUUID()
  cleIdempotence?: string;
}

export class TerminerCoupureDto extends Versionne {
  @ApiProperty({
    example: '2026-12-24T15:20:00Z',
    description: 'Fin, après le début et jamais dans le futur',
  })
  @IsISO8601({ strict: true }, { message: MESSAGE_DATE })
  fin: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Groupe démarré en cours de coupure' })
  @IsOptional()
  @IsUUID()
  groupeId?: string;

  @ApiPropertyOptional({ description: 'Groupe démarré en cours de coupure' })
  @IsOptional()
  @Transform(brut('groupeDemarre'))
  @IsBoolean()
  groupeDemarre?: boolean;

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  observations?: string;
}

export class AnnulerCoupureDto extends Versionne {
  @ApiProperty({ maxLength: 500 })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  motif: string;
}

export class ListCoupuresQueryDto extends PaginationDto {
  @ApiPropertyOptional({ example: '2026-12-01T00:00:00Z', description: 'Coupures commencées à partir de' })
  @IsOptional()
  @IsISO8601({ strict: true }, { message: MESSAGE_DATE })
  du?: string;

  @ApiPropertyOptional({ example: '2026-12-31T23:59:59Z', description: 'Coupures commencées jusqu’à' })
  @IsOptional()
  @IsISO8601({ strict: true }, { message: MESSAGE_DATE })
  au?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  groupeId?: string;

  @ApiPropertyOptional({ enum: ['true', 'false'], description: 'true : coupures en cours seulement' })
  @IsOptional()
  @IsIn(['true', 'false'])
  enCours?: 'true' | 'false';

  @ApiPropertyOptional({
    enum: ['true', 'false'],
    description: 'Inclure les coupures annulées (défaut false)',
  })
  @IsOptional()
  @IsIn(['true', 'false'])
  inclureAnnulees?: 'true' | 'false';
}

export class GroupeResumeDto {
  @ApiProperty() id: string;
  @ApiProperty() code: string;
  @ApiProperty() libelle: string;
}

export class CoupureCourantDto {
  @ApiProperty() id: string;
  @ApiProperty() debut: Date;
  @ApiProperty({ nullable: true, type: Date, description: 'null : coupure en cours' }) fin: Date | null;
  @ApiProperty({ nullable: true, type: Number, description: 'Durée, coupure terminée seulement' })
  dureeMinutes: number | null;
  @ApiProperty({ type: GroupeResumeDto, nullable: true }) groupe: GroupeResumeDto | null;
  @ApiProperty() groupeDemarre: boolean;
  @ApiProperty({ nullable: true, type: String }) observations: string | null;
  @ApiProperty() saisieParId: string;
  @ApiProperty({ nullable: true, type: Date }) annuleeLe: Date | null;
  @ApiProperty({ nullable: true, type: String }) motifAnnulation: string | null;
  @ApiProperty() version: number;
  @ApiProperty() createdAt: Date;
}

export class PaginatedCoupuresDto {
  @ApiProperty({ type: [CoupureCourantDto] }) data: CoupureCourantDto[];
  @ApiProperty({ type: PaginationMetaDto }) meta: PaginationMetaDto;
}
