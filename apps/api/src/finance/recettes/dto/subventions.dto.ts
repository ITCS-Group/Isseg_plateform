import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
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
import { FORME_MONTANT } from '../../engagements/dto/engagements.dto';
import {
  DATE_SEULE,
  EXERCICE_MAX,
  EXERCICE_MIN,
  MESSAGE_MONTANT,
  trim,
  valeurBrute,
} from './ordres-recettes.dto';

const siFourni = ValidateIf((_objet: object, valeur: unknown) => valeur !== undefined);
const siRenseigne = ValidateIf((_objet: object, valeur: unknown) => valeur !== undefined && valeur !== null);

/** État d'un trimestre, déduit des montants et de l'échéance à la lecture. */
export const ETATS_SUBVENTION = ['A_VENIR', 'PARTIEL', 'EN_RETARD', 'RECU'] as const;
export type EtatSubvention = (typeof ETATS_SUBVENTION)[number];

export class CreerSubventionDto {
  @ApiProperty({ minimum: EXERCICE_MIN, maximum: EXERCICE_MAX, example: 2027 })
  @Type(() => Number)
  @IsInt()
  @Min(EXERCICE_MIN)
  @Max(EXERCICE_MAX)
  exercice: number;

  @ApiProperty({ minimum: 1, maximum: 4 })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(4)
  trimestre: number;

  @ApiProperty({ example: '250000000', description: 'Montant attendu en GNF (chaîne décimale, > 0)' })
  @Transform(valeurBrute)
  @IsString()
  @Matches(FORME_MONTANT, { message: MESSAGE_MONTANT })
  montantAttendu: string;

  @ApiPropertyOptional({
    example: '2027-03-31',
    description: 'Échéance (AAAA-MM-JJ) ; par défaut, dernier jour du trimestre (hypothèse)',
  })
  @IsOptional()
  @Matches(DATE_SEULE, { message: 'dateEcheance : date au format AAAA-MM-JJ attendue' })
  @IsISO8601({ strict: true }, { message: 'dateEcheance : date invalide' })
  dateEcheance?: string;

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  observations?: string;
}

export class ModifierSubventionDto {
  @ApiProperty({ minimum: 1, description: 'Version lue (verrou optimiste)' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  version: number;

  @ApiPropertyOptional({ example: '250000000' })
  @siFourni
  @Transform(valeurBrute)
  @IsString()
  @Matches(FORME_MONTANT, { message: MESSAGE_MONTANT })
  montantAttendu?: string;

  @ApiPropertyOptional({ example: '2027-03-31' })
  @siFourni
  @Matches(DATE_SEULE, { message: 'dateEcheance : date au format AAAA-MM-JJ attendue' })
  @IsISO8601({ strict: true }, { message: 'dateEcheance : date invalide' })
  dateEcheance?: string;

  @ApiPropertyOptional({ maxLength: 1000, nullable: true })
  @siRenseigne
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  observations?: string | null;
}

export class AjouterReceptionDto {
  @ApiProperty({ minimum: 1, description: 'Version lue de la subvention (verrou optimiste)' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  version: number;

  @ApiProperty({ example: '2027-04-12', description: 'Date de réception (AAAA-MM-JJ), pas dans le futur' })
  @Matches(DATE_SEULE, { message: 'dateReception : date au format AAAA-MM-JJ attendue' })
  @IsISO8601({ strict: true }, { message: 'dateReception : date invalide' })
  dateReception: string;

  @ApiProperty({ example: '120000000', description: 'Montant reçu en GNF (chaîne décimale, > 0)' })
  @Transform(valeurBrute)
  @IsString()
  @Matches(FORME_MONTANT, { message: MESSAGE_MONTANT })
  montant: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Ordre de recettes correspondant (origine SUBVENTION_ETAT, émis ou recouvré, même exercice)',
  })
  @IsOptional()
  @IsUUID()
  ordreRecettesId?: string;

  @ApiPropertyOptional({ maxLength: 200, description: 'Référence du versement (avis de crédit…)' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  reference?: string;

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  observations?: string;
}

export class AnnulerReceptionDto {
  @ApiProperty({ minimum: 1, description: 'Version lue de la subvention (verrou optimiste)' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  version: number;

  @ApiProperty({ maxLength: 1000 })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  motif: string;
}

export class ListSubventionsQueryDto extends PaginationDto {
  @ApiPropertyOptional({ minimum: EXERCICE_MIN, maximum: EXERCICE_MAX })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(EXERCICE_MIN)
  @Max(EXERCICE_MAX)
  exercice?: number;
}

/** Trimestres échus non entièrement reçus (paginé). */
export class ListRetardsQueryDto extends PaginationDto {
  @ApiPropertyOptional({
    description: 'Seulement les trimestres jamais alertés ou alertés avant l’intervalle',
  })
  @IsOptional()
  @Transform(({ obj }: { obj: Record<string, unknown> }) =>
    obj.aAlerter === 'true' ? true : obj.aAlerter === 'false' ? false : obj.aAlerter,
  )
  @IsBoolean()
  aAlerter?: boolean;
}

export class SuiviQueryDto {
  @ApiProperty({ minimum: EXERCICE_MIN, maximum: EXERCICE_MAX, example: 2027 })
  @Type(() => Number)
  @IsInt()
  @Min(EXERCICE_MIN)
  @Max(EXERCICE_MAX)
  exercice: number;
}

export class SubventionResponseDto {
  @ApiProperty() id: string;
  @ApiProperty() exercice: number;
  @ApiProperty() trimestre: number;
  @ApiProperty({ example: '250000000.00' }) montantAttendu: string;
  @ApiProperty({ example: '120000000.00', description: 'Somme des réceptions non annulées' })
  montantRecu: string;
  @ApiProperty({ example: '130000000.00', description: 'Attendu − reçu (négatif : excédent)' })
  ecart: string;
  @ApiProperty({ example: '2027-03-31' }) dateEcheance: string;
  @ApiProperty({ enum: ETATS_SUBVENTION }) etat: EtatSubvention;
  @ApiProperty({ description: 'Jours écoulés depuis l’échéance si EN_RETARD, sinon 0' }) joursRetard: number;
  @ApiProperty({ nullable: true, type: String }) observations: string | null;
  @ApiProperty() alertes: number;
  @ApiProperty({ nullable: true, type: Date }) derniereAlerteLe: Date | null;
  @ApiProperty() version: number;
  @ApiProperty() createdAt: Date;
  @ApiProperty() updatedAt: Date;
}

export class ReceptionSubventionDto {
  @ApiProperty() id: string;
  @ApiProperty({ example: '2027-04-12' }) dateReception: string;
  @ApiProperty({ example: '120000000.00' }) montant: string;
  @ApiProperty({ nullable: true, type: String }) ordreRecettesId: string | null;
  @ApiProperty({ nullable: true, type: String }) reference: string | null;
  @ApiProperty({ nullable: true, type: String }) observations: string | null;
  @ApiProperty() saisieParId: string;
  @ApiProperty({ nullable: true, type: Date }) annuleeLe: Date | null;
  @ApiProperty({ nullable: true, type: String }) annuleeParId: string | null;
  @ApiProperty({ nullable: true, type: String }) motifAnnulation: string | null;
  @ApiProperty() createdAt: Date;
}

export class SubventionDetailDto extends SubventionResponseDto {
  @ApiProperty({ type: [ReceptionSubventionDto], description: 'Réceptions, annulées comprises' })
  receptions: ReceptionSubventionDto[];
}

export class PaginatedSubventionsResponseDto {
  @ApiProperty({ type: [SubventionResponseDto] }) data: SubventionResponseDto[];
  @ApiProperty({ type: PaginationMetaDto }) meta: PaginationMetaDto;
}

export class SuiviTrimestreDto {
  @ApiProperty() trimestre: number;
  @ApiProperty({
    type: SubventionResponseDto,
    nullable: true,
    description: 'null : aucun montant attendu saisi',
  })
  subvention: SubventionResponseDto | null;
}

/** Suivi d'un exercice : attendu / reçu / écart par trimestre et totaux. */
export class SuiviExerciceDto {
  @ApiProperty() exercice: number;
  @ApiProperty({ type: [SuiviTrimestreDto] }) trimestres: SuiviTrimestreDto[];
  @ApiProperty({ example: '1000000000.00' }) totalAttendu: string;
  @ApiProperty({ example: '370000000.00' }) totalRecu: string;
  @ApiProperty({ example: '630000000.00' }) totalEcart: string;
  @ApiProperty({ description: 'Trimestres en retard' }) trimestresEnRetard: number;
}

export class AlertesSubventionsResponseDto {
  @ApiProperty({ description: 'Trimestres en retard alertés par cet appel' }) trimestresAlertes: number;
  @ApiProperty({ description: 'Notifications créées' }) notifications: number;
}
