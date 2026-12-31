import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { TypeMouvementConsommable } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  registerDecorator,
  ValidateNested,
} from 'class-validator';
import { PaginationDto, PaginationMetaDto } from '../../common/dto/pagination.dto';
import { dateExiste, FORME_HEURE } from '../../emploi-du-temps/horaires';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
/** Un champ facultatif laissé vide vaut « absent ». */
const trimOuNul = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() || null : value;
const majuscules = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toUpperCase() : value;
/** Valeur brute : la conversion implicite ferait de « oui » un `true` et de 2.5 le texte « 2.5 ». */
const brut =
  (champ: string) =>
  ({ obj }: { obj: Record<string, unknown> }) =>
    obj[champ];

/** Quantités en texte décimal (pas de flottant) : trois décimales au plus. */
const QUANTITE = /^\d{1,9}(\.\d{1,3})?$/;
const MESSAGE_QUANTITE = '$property : nombre attendu en texte, trois décimales au plus (ex. "2.5")';
const FORME_CODE = /^[A-Z0-9][A-Z0-9_-]{0,29}$/;

/** Date réelle au format AAAA-MM-JJ, sans heure ni fuseau. */
function IsJour() {
  return (cible: object, propertyName: string): void => {
    registerDecorator({
      name: 'isJour',
      target: cible.constructor,
      propertyName,
      options: { message: '$property : date attendue au format AAAA-MM-JJ' },
      validator: { validate: (valeur: unknown) => typeof valeur === 'string' && dateExiste(valeur) },
    });
  };
}

export class AnnulerDto {
  @ApiProperty({ maxLength: 500 })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  motif: string;
}

class RechercheDto extends PaginationDto {
  @ApiPropertyOptional({ maxLength: 100 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  q?: string;
}

class PeriodeQueryDto extends PaginationDto {
  @ApiPropertyOptional({ example: '2026-10-01' }) @IsOptional() @IsJour() du?: string;
  @ApiPropertyOptional({ example: '2027-07-31' }) @IsOptional() @IsJour() au?: string;

  @ApiPropertyOptional({ enum: ['true', 'false'], default: 'false' })
  @IsOptional()
  @IsIn(['true', 'false'])
  inclureAnnules?: 'true' | 'false';
}

// ── Laboratoires ────────────────────────────────────────────────────────────

class FicheLaboratoireDto {
  @ApiProperty({ maxLength: 200, example: 'Laboratoire de chimie' })
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  libelle: string;

  @ApiPropertyOptional({ format: 'uuid', nullable: true, type: String })
  @IsOptional()
  @IsUUID()
  localId?: string | null;

  @ApiPropertyOptional({
    format: 'uuid',
    nullable: true,
    type: String,
    description: 'Compte d’un membre actif du personnel (recherche : GET /messages/destinataires)',
  })
  @IsOptional()
  @IsUUID()
  responsableId?: string | null;
}

export class CreerLaboratoireDto extends FicheLaboratoireDto {
  @ApiProperty({ example: 'LAB-CHIM', description: 'Unique, converti en majuscules, jamais modifié ensuite' })
  @Transform(majuscules)
  @IsString()
  @Matches(FORME_CODE, { message: 'code : lettres, chiffres, « - » ou « _ », 30 caractères au plus' })
  code: string;
}

/** Remplace la fiche : un champ facultatif absent est vidé. */
export class ModifierLaboratoireDto extends FicheLaboratoireDto {
  @ApiProperty({ description: 'false : plus aucune saisie, historique conservé' })
  @Transform(brut('actif'))
  @IsBoolean()
  actif: boolean;

  @ApiProperty({ minimum: 1 }) @IsInt() @Min(1) version: number;
}

export class ListLaboratoiresQueryDto extends RechercheDto {
  @ApiPropertyOptional({ enum: ['true', 'false'] })
  @IsOptional()
  @IsIn(['true', 'false'])
  actif?: 'true' | 'false';
}

export class ListClassesLaboratoiresQueryDto extends RechercheDto {}

export class AccesLaboratoiresDto {
  @ApiProperty({ description: 'Crée les laboratoires et désigne les responsables' }) gestion: boolean;
  @ApiProperty({ description: 'Voit au moins un laboratoire, ou tous par son rôle' }) consultation: boolean;
}

class LocalLaboratoireDto {
  @ApiProperty() id: string;
  @ApiProperty() code: string;
  @ApiProperty() libelle: string;
  @ApiProperty() batiment: string;
}

class ResponsableDto {
  @ApiProperty() id: string;
  @ApiProperty() nom: string;
  @ApiProperty() prenom: string;
}

export class LaboratoireDto {
  @ApiProperty() id: string;
  @ApiProperty() code: string;
  @ApiProperty() libelle: string;
  @ApiProperty() actif: boolean;
  @ApiProperty() version: number;
  @ApiProperty({ type: LocalLaboratoireDto, nullable: true }) local: LocalLaboratoireDto | null;
  @ApiProperty({ type: ResponsableDto, nullable: true }) responsable: ResponsableDto | null;
  @ApiProperty({ description: 'L’appelant peut saisir matériel, stocks et séances' }) peutSaisir: boolean;
}

export class LaboratoireDetailDto extends LaboratoireDto {
  @ApiProperty({ description: 'Désignations encore à l’inventaire' }) equipements: number;
  @ApiProperty({ description: 'Désignations dont une partie est en panne' }) equipementsEnPanne: number;
  @ApiProperty() consommables: number;
  @ApiProperty({ description: 'Consommables au seuil d’alerte ou dessous' }) consommablesSousSeuil: number;
}

export class PaginatedLaboratoiresDto {
  @ApiProperty({ type: [LaboratoireDto] }) data: LaboratoireDto[];
  @ApiProperty({ type: PaginationMetaDto }) meta: PaginationMetaDto;
}

export class ClasseLaboratoireDto {
  @ApiProperty() id: string;
  @ApiProperty() codeClasse: string;
  @ApiProperty() libelle: string;
}

export class PaginatedClassesLaboratoiresDto {
  @ApiProperty({ type: [ClasseLaboratoireDto] }) data: ClasseLaboratoireDto[];
  @ApiProperty({ type: PaginationMetaDto }) meta: PaginationMetaDto;
}

// ── Équipements ─────────────────────────────────────────────────────────────

export class CreerEquipementDto {
  @ApiProperty({ maxLength: 200, example: 'Microscope optique' })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  designation: string;

  @ApiProperty({ minimum: 0, maximum: 100000, description: '0 : sorti de l’inventaire' })
  @IsInt()
  @Min(0)
  @Max(100_000)
  quantite: number;

  @ApiProperty({ minimum: 0, description: 'Part de la quantité qui ne fonctionne pas' })
  @IsInt()
  @Min(0)
  @Max(100_000)
  enPanne: number;

  @ApiPropertyOptional({ maxLength: 500, nullable: true, type: String })
  @IsOptional()
  @Transform(trimOuNul)
  @IsString()
  @MaxLength(500)
  observations?: string | null;
}

export class ModifierEquipementDto extends CreerEquipementDto {
  @ApiProperty({ minimum: 1 }) @IsInt() @Min(1) version: number;
}

export class ListEquipementsQueryDto extends RechercheDto {
  @ApiPropertyOptional({ enum: ['EN_PANNE', 'SORTI'], description: 'Absent : encore à l’inventaire' })
  @IsOptional()
  @IsIn(['EN_PANNE', 'SORTI'])
  etat?: 'EN_PANNE' | 'SORTI';
}

export class EquipementDto {
  @ApiProperty() id: string;
  @ApiProperty() designation: string;
  @ApiProperty() quantite: number;
  @ApiProperty() enPanne: number;
  @ApiProperty({ nullable: true, type: String }) observations: string | null;
  @ApiProperty() version: number;
}

export class PaginatedEquipementsDto {
  @ApiProperty({ type: [EquipementDto] }) data: EquipementDto[];
  @ApiProperty({ type: PaginationMetaDto }) meta: PaginationMetaDto;
}

// ── Consommables et mouvements ──────────────────────────────────────────────

export class CreerConsommableDto {
  @ApiProperty({ maxLength: 200, example: 'Éthanol 96 %' })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  designation: string;

  @ApiProperty({ maxLength: 30, example: 'L', description: 'Fixée au premier mouvement' })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(30)
  unite: string;

  @ApiPropertyOptional({ nullable: true, type: String, example: '2', description: 'Nul : aucune alerte' })
  @IsOptional()
  @Transform(brut('seuilAlerte'))
  @IsString()
  @Matches(QUANTITE, { message: MESSAGE_QUANTITE })
  seuilAlerte?: string | null;
}

export class ModifierConsommableDto extends CreerConsommableDto {
  @ApiProperty({ minimum: 1 }) @IsInt() @Min(1) version: number;
}

export class ListConsommablesQueryDto extends RechercheDto {
  @ApiPropertyOptional({ enum: ['true'], description: 'Seulement ceux au seuil d’alerte ou dessous' })
  @IsOptional()
  @IsIn(['true'])
  sousSeuil?: 'true';
}

export class ConsommableDto {
  @ApiProperty() id: string;
  @ApiProperty() laboratoireId: string;
  @ApiProperty() designation: string;
  @ApiProperty() unite: string;
  @ApiProperty({ nullable: true, type: String }) seuilAlerte: string | null;
  @ApiProperty({ example: '4.5' }) stock: string;
  @ApiProperty() sousSeuil: boolean;
  @ApiProperty() version: number;
}

export class PaginatedConsommablesDto {
  @ApiProperty({ type: [ConsommableDto] }) data: ConsommableDto[];
  @ApiProperty({ type: PaginationMetaDto }) meta: PaginationMetaDto;
}

export class SaisirMouvementDto {
  @ApiProperty({ enum: TypeMouvementConsommable }) @IsEnum(TypeMouvementConsommable) type: TypeMouvementConsommable;
  @ApiProperty({ example: '2027-01-11', description: 'Jamais dans le futur' }) @IsJour() date: string;

  @ApiProperty({ example: '2.5' })
  @Transform(brut('quantite'))
  @IsString()
  @Matches(QUANTITE, { message: MESSAGE_QUANTITE })
  quantite: string;

  @ApiPropertyOptional({
    maxLength: 500,
    nullable: true,
    type: String,
    description: 'Obligatoire pour une sortie (perte, casse, péremption…) ; provenance pour une entrée',
  })
  @IsOptional()
  @Transform(trimOuNul)
  @IsString()
  @MaxLength(500)
  motif?: string | null;

  @ApiPropertyOptional({ format: 'uuid', description: 'Renvoyer la même clé rejoue la saisie sans doublon' })
  @IsOptional()
  @IsUUID()
  cleIdempotence?: string;
}

export class ListMouvementsQueryDto extends PeriodeQueryDto {}

export class MouvementDto {
  @ApiProperty() id: string;
  @ApiProperty({ enum: TypeMouvementConsommable }) type: TypeMouvementConsommable;
  @ApiProperty({ example: '2027-01-11' }) date: string;
  @ApiProperty({ example: '2.5' }) quantite: string;
  @ApiProperty({ nullable: true, type: String }) motif: string | null;
  @ApiProperty({ nullable: true, type: Object, description: 'Séance qui a consommé' })
  seance: { id: string; intitule: string } | null;
  @ApiProperty({ nullable: true, type: Date }) annuleLe: Date | null;
  @ApiProperty({ nullable: true, type: String }) motifAnnulation: string | null;
}

export class PaginatedMouvementsDto {
  @ApiProperty({ type: [MouvementDto] }) data: MouvementDto[];
  @ApiProperty({ type: PaginationMetaDto }) meta: PaginationMetaDto;
}

export class MouvementEtStockDto {
  @ApiProperty({ type: MouvementDto }) mouvement: MouvementDto;
  @ApiProperty({ type: ConsommableDto }) consommable: ConsommableDto;
}

// ── Séances de travaux pratiques ────────────────────────────────────────────

export class ConsommationDto {
  @ApiProperty({ format: 'uuid' }) @IsUUID() consommableId: string;

  @ApiProperty({ example: '0.5' })
  @Transform(brut('quantite'))
  @IsString()
  @Matches(QUANTITE, { message: MESSAGE_QUANTITE })
  quantite: string;
}

export class EnregistrerSeanceDto {
  @ApiProperty({ example: '2027-01-11', description: 'Jamais dans le futur' }) @IsJour() date: string;

  @ApiProperty({ example: '08:30' })
  @IsString()
  @Matches(FORME_HEURE, { message: 'debut : heure attendue au format HH:MM' })
  debut: string;

  @ApiProperty({ example: '10:30' })
  @IsString()
  @Matches(FORME_HEURE, { message: 'fin : heure attendue au format HH:MM' })
  fin: string;

  @ApiProperty({ maxLength: 300, example: 'Dosage acide-base' })
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(300)
  intitule: string;

  @ApiPropertyOptional({
    format: 'uuid',
    nullable: true,
    type: String,
    description: 'Absente pour un groupe extérieur ou plusieurs classes réunies',
  })
  @IsOptional()
  @IsUUID()
  classeId?: string | null;

  @ApiProperty({ minimum: 1, maximum: 1000 }) @IsInt() @Min(1) @Max(1000) effectif: number;

  @ApiPropertyOptional({ maxLength: 1000, nullable: true, type: String })
  @IsOptional()
  @Transform(trimOuNul)
  @IsString()
  @MaxLength(1000)
  observations?: string | null;

  @ApiPropertyOptional({ type: [ConsommationDto], description: 'Déduites du stock' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @ArrayUnique((c: ConsommationDto) => c?.consommableId, { message: 'Un consommable figure deux fois' })
  @ValidateNested({ each: true })
  @Type(() => ConsommationDto)
  consommations?: ConsommationDto[];

  @ApiPropertyOptional({ format: 'uuid', description: 'Renvoyer la même clé rejoue la saisie sans doublon' })
  @IsOptional()
  @IsUUID()
  cleIdempotence?: string;
}

export class ListSeancesQueryDto extends PeriodeQueryDto {
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() classeId?: string;
}

export class ConsommationSeanceDto {
  @ApiProperty() consommableId: string;
  @ApiProperty() designation: string;
  @ApiProperty() unite: string;
  @ApiProperty({ example: '0.5' }) quantite: string;
}

export class SeanceTpDto {
  @ApiProperty() id: string;
  @ApiProperty() laboratoireId: string;
  @ApiProperty({ example: '2027-01-11' }) date: string;
  @ApiProperty({ example: '08:30' }) debut: string;
  @ApiProperty({ example: '10:30' }) fin: string;
  @ApiProperty() intitule: string;
  @ApiProperty({ type: ClasseLaboratoireDto, nullable: true }) classe: ClasseLaboratoireDto | null;
  @ApiProperty() effectif: number;
  @ApiProperty({ nullable: true, type: String }) observations: string | null;
  @ApiProperty({ nullable: true, type: Date }) annuleeLe: Date | null;
  @ApiProperty({ nullable: true, type: String }) motifAnnulation: string | null;
  @ApiProperty({ type: [ConsommationSeanceDto] }) consommations: ConsommationSeanceDto[];
}

export class PaginatedSeancesTpDto {
  @ApiProperty({ type: [SeanceTpDto] }) data: SeanceTpDto[];
  @ApiProperty({ type: PaginationMetaDto }) meta: PaginationMetaDto;
}

// ── Bilan d'une période ─────────────────────────────────────────────────────

export class BilanLaboratoireQueryDto {
  @ApiProperty({ example: '2026-10-01' }) @IsJour() du: string;
  @ApiProperty({ example: '2027-07-31', description: 'Une année au plus après `du`' }) @IsJour() au: string;
}

class BilanClasseDto {
  @ApiProperty({ type: ClasseLaboratoireDto, nullable: true }) classe: ClasseLaboratoireDto | null;
  @ApiProperty() seances: number;
  @ApiProperty({ description: 'Somme des effectifs' }) participations: number;
}

class BilanConsommableDto {
  @ApiProperty() id: string;
  @ApiProperty() designation: string;
  @ApiProperty() unite: string;
  @ApiProperty() entrees: string;
  @ApiProperty({ description: 'Consommé en séance' }) seances: string;
  @ApiProperty({ description: 'Pertes, casse, péremption…' }) autresSorties: string;
  @ApiProperty({ description: 'Stock actuel, pas celui de fin de période' }) stock: string;
}

export class BilanLaboratoireDto {
  @ApiProperty() du: string;
  @ApiProperty() au: string;
  @ApiProperty() seances: number;
  @ApiProperty() minutes: number;
  @ApiProperty({ description: 'Somme des effectifs' }) participations: number;
  @ApiProperty({ type: [BilanClasseDto] }) parClasse: BilanClasseDto[];
  @ApiProperty({ type: [BilanConsommableDto], description: 'Mouvementés dans la période, 200 au plus' })
  consommables: BilanConsommableDto[];
  @ApiProperty({ description: 'Nombre réel de consommables mouvementés' }) consommablesTotal: number;
  @ApiProperty({ description: 'Matériel à l’inventaire aujourd’hui' }) equipementsQuantite: number;
  @ApiProperty() equipementsEnPanne: number;
}
