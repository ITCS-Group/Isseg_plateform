import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { StatutMarche } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsDateString,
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
import { ActeurFinanceDto } from '../../common/acteur.dto';
import { FORME_MONTANT } from '../../engagements/dto/engagements.dto';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
/**
 * Garde la valeur reçue telle quelle : la conversion implicite du ValidationPipe
 * transformerait un nombre JSON (flottant) en chaîne, qui passerait alors le contrôle.
 */
const valeurBrute = ({ obj, key }: { obj: Record<string, unknown>; key: string }) => obj[key];
const booleen = ({ obj, key }: { obj: Record<string, unknown>; key: string }) =>
  obj[key] === 'true' ? true : obj[key] === 'false' ? false : obj[key];
const MESSAGE_MONTANT = 'montant : nombre décimal positif en chaîne (ex. « 1500000 » ou « 1500000.50 »)';
const FORME_DATE = /^\d{4}-\d{2}-\d{2}$/;
const MESSAGE_DATE = 'date attendue au format AAAA-MM-JJ';
/** Accepte `null` (effacer la valeur) en plus de l'absence. */
const siPresent = (_o: unknown, v: unknown) => v !== null && v !== undefined;

// ── Plans de passation ─────────────────────────────────────────────────────

export class CreerPlanPassationDto {
  @ApiProperty({ example: 2027, minimum: 2000, maximum: 2100, description: 'Exercice budgétaire' })
  @Type(() => Number)
  @IsInt()
  @Min(2000)
  @Max(2100)
  exercice: number;

  @ApiProperty({ maxLength: 200, example: 'Plan de passation des marchés 2027' })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  intitule: string;

  @ApiPropertyOptional({ maxLength: 2000 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  observations?: string;
}

export class VersionDto {
  @ApiProperty({ minimum: 1, description: 'Version lue (verrou optimiste)' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  version: number;
}

export class ModifierPlanPassationDto extends VersionDto {
  @ApiPropertyOptional({ maxLength: 200 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  intitule?: string;

  @ApiPropertyOptional({ maxLength: 2000, nullable: true, description: '`null` efface les observations' })
  @ValidateIf(siPresent)
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  observations?: string | null;
}

export class ListPlansPassationQueryDto extends PaginationDto {
  @ApiPropertyOptional({ minimum: 2000, maximum: 2100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(2000)
  @Max(2100)
  exercice?: number;
}

export class PlanPassationResponseDto {
  @ApiProperty() id: string;
  @ApiProperty() exercice: number;
  @ApiProperty() intitule: string;
  @ApiProperty({ nullable: true, type: String }) observations: string | null;
  @ApiProperty() createurId: string;
  @ApiProperty() version: number;
  @ApiProperty() createdAt: Date;
  @ApiProperty() updatedAt: Date;
}

export class PlanPassationDetailDto extends PlanPassationResponseDto {
  @ApiProperty({ description: 'Nombre de lignes du plan' }) nombreLignes: number;
  @ApiProperty({ example: '250000000.00', description: 'Somme des montants estimés (GNF)' })
  montantEstimeTotal: string;
}

export class PaginatedPlansPassationResponseDto {
  @ApiProperty({ type: [PlanPassationResponseDto] }) data: PlanPassationResponseDto[];
  @ApiProperty({ type: PaginationMetaDto }) meta: PaginationMetaDto;
}

// ── Lignes du plan ─────────────────────────────────────────────────────────

export class CreerLignePlanDto {
  @ApiProperty({ maxLength: 500, example: 'Acquisition de matériel informatique' })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  objet: string;

  @ApiProperty({
    maxLength: 100,
    description: 'Type de marché : code de MARCHES_TYPES si ce référentiel est configuré, texte libre sinon',
  })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  typeMarche: string;

  @ApiProperty({
    maxLength: 100,
    description:
      'Mode de passation : code de MARCHES_MODES_PASSATION si ce référentiel est configuré, texte libre sinon',
  })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  modePassation: string;

  @ApiProperty({ example: '150000000', description: 'Montant estimé en GNF (chaîne décimale)' })
  @Transform(valeurBrute)
  @IsString()
  @Matches(FORME_MONTANT, { message: MESSAGE_MONTANT })
  montantEstime: string;

  @ApiPropertyOptional({ example: '2027-02-01', description: 'Lancement prévu (AAAA-MM-JJ)' })
  @IsOptional()
  @Matches(FORME_DATE, { message: MESSAGE_DATE })
  @IsDateString({ strict: true })
  dateLancementPrevue?: string;

  @ApiPropertyOptional({ example: '2027-04-15', description: 'Attribution prévue (AAAA-MM-JJ)' })
  @IsOptional()
  @Matches(FORME_DATE, { message: MESSAGE_DATE })
  @IsDateString({ strict: true })
  dateAttributionPrevue?: string;

  @ApiPropertyOptional({ example: '2027-09-30', description: 'Fin d’exécution prévue (AAAA-MM-JJ)' })
  @IsOptional()
  @Matches(FORME_DATE, { message: MESSAGE_DATE })
  @IsDateString({ strict: true })
  dateFinPrevue?: string;

  @ApiPropertyOptional({ maxLength: 2000 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  observations?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Clé d’idempotence : renvoyer la même clé rend la ligne déjà ajoutée, sans doublon',
  })
  @IsOptional()
  @IsUUID()
  cleIdempotence?: string;
}

export class ModifierLignePlanDto extends VersionDto {
  @ApiPropertyOptional({ maxLength: 500 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  objet?: string;

  @ApiPropertyOptional({ maxLength: 100 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  typeMarche?: string;

  @ApiPropertyOptional({ maxLength: 100 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  modePassation?: string;

  @ApiPropertyOptional({ example: '150000000' })
  @IsOptional()
  @Transform(valeurBrute)
  @IsString()
  @Matches(FORME_MONTANT, { message: MESSAGE_MONTANT })
  montantEstime?: string;

  @ApiPropertyOptional({ nullable: true, example: '2027-02-01', description: '`null` efface la date' })
  @ValidateIf(siPresent)
  @Matches(FORME_DATE, { message: MESSAGE_DATE })
  @IsDateString({ strict: true })
  dateLancementPrevue?: string | null;

  @ApiPropertyOptional({ nullable: true, example: '2027-04-15' })
  @ValidateIf(siPresent)
  @Matches(FORME_DATE, { message: MESSAGE_DATE })
  @IsDateString({ strict: true })
  dateAttributionPrevue?: string | null;

  @ApiPropertyOptional({ nullable: true, example: '2027-09-30' })
  @ValidateIf(siPresent)
  @Matches(FORME_DATE, { message: MESSAGE_DATE })
  @IsDateString({ strict: true })
  dateFinPrevue?: string | null;

  @ApiPropertyOptional({ maxLength: 2000, nullable: true })
  @ValidateIf(siPresent)
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  observations?: string | null;
}

export class MarcheCourantResumeDto {
  @ApiProperty() id: string;
  @ApiProperty({ enum: StatutMarche }) statut: StatutMarche;
}

export class LignePlanResponseDto {
  @ApiProperty() id: string;
  @ApiProperty() planId: string;
  @ApiProperty({ description: 'Rang de la ligne dans le plan' }) numeroLigne: number;
  @ApiProperty() objet: string;
  @ApiProperty() typeMarche: string;
  @ApiProperty() modePassation: string;
  @ApiProperty({ example: '150000000.00' }) montantEstime: string;
  @ApiProperty({ nullable: true, type: String, example: '2027-02-01' }) dateLancementPrevue: string | null;
  @ApiProperty({ nullable: true, type: String }) dateAttributionPrevue: string | null;
  @ApiProperty({ nullable: true, type: String }) dateFinPrevue: string | null;
  @ApiProperty({ nullable: true, type: String }) observations: string | null;
  @ApiProperty() version: number;
  @ApiProperty() updatedAt: Date;
  @ApiProperty({
    type: MarcheCourantResumeDto,
    nullable: true,
    description: 'Dernier marché de la ligne, s’il existe',
  })
  marche: MarcheCourantResumeDto | null;
}

export class PaginatedLignesPlanResponseDto {
  @ApiProperty({ type: [LignePlanResponseDto] }) data: LignePlanResponseDto[];
  @ApiProperty({ type: PaginationMetaDto }) meta: PaginationMetaDto;
}

// ── Marchés ────────────────────────────────────────────────────────────────

export class CreerMarcheDto {
  @ApiProperty({ format: 'uuid', description: 'Ligne du plan de passation' })
  @IsUUID()
  ligneId: string;

  @ApiPropertyOptional({ maxLength: 500, description: 'Objet du marché (défaut : objet de la ligne)' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  objet?: string;

  @ApiPropertyOptional({ maxLength: 100, description: 'Référence officielle du marché (unique)' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  reference?: string;
}

export class TransitionMarcheDto extends VersionDto {
  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  observations?: string;
}

export class AttribuerMarcheDto extends TransitionMarcheDto {
  @ApiProperty({ maxLength: 300, description: 'Attributaire (titulaire du marché)' })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(300)
  titulaire: string;

  @ApiProperty({ example: '142500000', description: 'Montant attribué en GNF (chaîne décimale)' })
  @Transform(valeurBrute)
  @IsString()
  @Matches(FORME_MONTANT, { message: MESSAGE_MONTANT })
  montantAttribue: string;

  @ApiPropertyOptional({ example: '2027-04-10', description: 'Date d’attribution (défaut : aujourd’hui)' })
  @IsOptional()
  @Matches(FORME_DATE, { message: MESSAGE_DATE })
  @IsDateString({ strict: true })
  dateAttribution?: string;

  @ApiPropertyOptional({ maxLength: 100, description: 'Référence officielle, si elle n’est pas déjà saisie' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  reference?: string;
}

export class ExecuterMarcheDto extends TransitionMarcheDto {
  @ApiPropertyOptional({ format: 'uuid', description: 'Engagement de dépense du marché (F-02)' })
  @IsOptional()
  @IsUUID()
  engagementId?: string;

  @ApiPropertyOptional({
    example: '2027-09-30',
    description: 'Fin d’exécution contractuelle : échéance de l’étape (défaut : délai configuré)',
  })
  @IsOptional()
  @Matches(FORME_DATE, { message: MESSAGE_DATE })
  @IsDateString({ strict: true })
  dateFinExecution?: string;
}

export class ReceptionMarcheDto extends TransitionMarcheDto {
  @ApiPropertyOptional({ example: '2027-09-28', description: 'Date de réception (défaut : aujourd’hui)' })
  @IsOptional()
  @Matches(FORME_DATE, { message: MESSAGE_DATE })
  @IsDateString({ strict: true })
  dateReception?: string;
}

export class LiquiderMarcheDto extends TransitionMarcheDto {
  @ApiPropertyOptional({
    type: [String],
    format: 'uuid',
    maxItems: 50,
    description: 'Liquidations (F-04) du marché : mandat non annulé, engagement du marché s’il est renseigné',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @ArrayUnique()
  @IsUUID('all', { each: true })
  liquidationIds?: string[];
}

export class MotifMarcheDto extends VersionDto {
  @ApiProperty({ maxLength: 1000 })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  motif: string;
}

export class ListMarchesQueryDto extends PaginationDto {
  @ApiPropertyOptional({ enum: StatutMarche })
  @IsOptional()
  @IsEnum(StatutMarche)
  statut?: StatutMarche;

  @ApiPropertyOptional({ minimum: 2000, maximum: 2100, description: 'Exercice du plan de passation' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(2000)
  @Max(2100)
  exercice?: number;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  ligneId?: string;

  @ApiPropertyOptional({ description: 'Seulement les marchés dont l’échéance de l’étape est dépassée' })
  @IsOptional()
  @Transform(booleen)
  @IsBoolean()
  enRetard?: boolean;

  @ApiPropertyOptional({ maxLength: 100, description: 'Recherche dans la référence, l’objet, le titulaire' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  q?: string;
}

export class RetardsMarchesQueryDto extends PaginationDto {
  @ApiPropertyOptional({ enum: StatutMarche, description: 'Étape en retard' })
  @IsOptional()
  @IsEnum(StatutMarche)
  statut?: StatutMarche;
}

export class LigneResumeDto {
  @ApiProperty() id: string;
  @ApiProperty() numeroLigne: number;
  @ApiProperty() typeMarche: string;
  @ApiProperty() modePassation: string;
  @ApiProperty({ example: '150000000.00' }) montantEstime: string;
  @ApiProperty({ description: 'Exercice du plan' }) exercice: number;
}

export class MarcheResponseDto {
  @ApiProperty() id: string;
  @ApiProperty() ligneId: string;
  @ApiProperty({ type: LigneResumeDto }) ligne: LigneResumeDto;
  @ApiProperty({ nullable: true, type: String }) reference: string | null;
  @ApiProperty() objet: string;
  @ApiProperty({ enum: StatutMarche }) statut: StatutMarche;
  @ApiProperty({ description: 'Entrée dans l’étape courante' }) etapeDepuis: Date;
  @ApiProperty({ nullable: true, type: Date, description: 'Échéance interne de l’étape' })
  echeanceEtape: Date | null;
  @ApiProperty({ description: 'Échéance de l’étape dépassée' }) enRetard: boolean;
  @ApiProperty({ description: 'Jours de retard (0 sans retard)' }) joursRetard: number;
  @ApiProperty({ nullable: true, type: String }) titulaire: string | null;
  @ApiProperty({ nullable: true, type: String, example: '142500000.00' }) montantAttribue: string | null;
  @ApiProperty({ nullable: true, type: String, example: '2027-04-10' }) dateAttribution: string | null;
  @ApiProperty({ nullable: true, type: String }) engagementId: string | null;
  @ApiProperty({ nullable: true, type: String }) dateReception: string | null;
  @ApiProperty({ nullable: true, type: String }) motifCloture: string | null;
  @ApiProperty() alertes: number;
  @ApiProperty({ nullable: true, type: Date }) derniereAlerteLe: Date | null;
  @ApiProperty() createurId: string;
  @ApiProperty() version: number;
  @ApiProperty() updatedAt: Date;
}

export class HistoriqueMarcheDto {
  @ApiProperty() id: string;
  @ApiProperty({ enum: StatutMarche, nullable: true }) statutAvant: StatutMarche | null;
  @ApiProperty({ enum: StatutMarche }) statutApres: StatutMarche;
  @ApiProperty({ nullable: true, type: Date }) echeance: Date | null;
  @ApiProperty({ nullable: true, type: String }) motif: string | null;
  @ApiProperty({ nullable: true, type: Object }) details: unknown;
  @ApiProperty() acteurId: string;
  @ApiProperty({ type: ActeurFinanceDto }) acteur: ActeurFinanceDto;
  @ApiProperty() createdAt: Date;
}

export class LiquidationMarcheDto {
  @ApiProperty() id: string;
  @ApiProperty() numero: string;
  @ApiProperty({ example: '142500000.00' }) montant: string;
  @ApiProperty({ nullable: true, type: String, description: 'Statut du mandat (F-04)' })
  statutMandat: string | null;
}

export class MarcheDetailDto extends MarcheResponseDto {
  @ApiProperty({ type: [HistoriqueMarcheDto] }) historique: HistoriqueMarcheDto[];
  @ApiProperty({ type: [LiquidationMarcheDto] }) liquidations: LiquidationMarcheDto[];
}

export class PaginatedMarchesResponseDto {
  @ApiProperty({ type: [MarcheResponseDto] }) data: MarcheResponseDto[];
  @ApiProperty({ type: PaginationMetaDto }) meta: PaginationMetaDto;
}

export class AlertesMarchesResponseDto {
  @ApiProperty({ description: 'Marchés en retard ayant fait l’objet d’une alerte' }) alertes: number;
  @ApiProperty({ description: 'Notifications envoyées' }) notifications: number;
}
