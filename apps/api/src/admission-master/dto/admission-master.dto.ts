import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ActionCandidature, StatutCandidature } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  Equals,
  IsArray,
  IsBoolean,
  IsEmail,
  IsEnum,
  IsIn,
  IsInt,
  IsNumber,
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
import { dateExiste } from '../../emploi-du-temps/horaires';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
/** Un champ facultatif laissé vide vaut « absent ». */
const trimOuNul = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() || null : value;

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

class VersionDto {
  @ApiProperty({ minimum: 1, description: 'Version lue (verrou optimiste)' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  version: number;
}

// ── Campagnes ────────────────────────────────────────────────────────────────

export class PieceDemandeeDto {
  @ApiPropertyOptional({ format: 'uuid', description: 'Pièce existante ; absent pour une nouvelle' })
  @IsOptional()
  @IsUUID()
  id?: string;

  @ApiProperty({ maxLength: 200 })
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  libelle: string;

  @ApiProperty({ description: 'Exigée pour que le dossier soit recevable' })
  @IsBoolean()
  obligatoire: boolean;
}

class ContenuCampagneDto {
  @ApiProperty({ minimum: 1, maximum: 1000 }) @IsInt() @Min(1) @Max(1000) places: number;
  @ApiProperty({ example: '2026-11-30', description: 'Dernier jour de dépôt, compris' })
  @IsJour()
  dateLimite: string;

  @ApiPropertyOptional({ nullable: true, type: Number, description: 'En francs guinéens ; nul : aucun frais' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100_000_000)
  fraisDossier?: number | null;

  @ApiProperty({ type: [PieceDemandeeDto], description: 'Dans l’ordre d’affichage, 30 au plus' })
  @IsArray()
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => PieceDemandeeDto)
  pieces: PieceDemandeeDto[];
}

export class CreerCampagneDto extends ContenuCampagneDto {
  @ApiProperty({ format: 'uuid', description: 'Programme de master (filière)' }) @IsUUID() filiereId: string;
  @ApiProperty({ format: 'uuid' }) @IsUUID() anneeId: string;
}

/** Remplace la liste des pièces : une pièce déjà reçue d'un candidat ne se retire pas. */
export class ModifierCampagneDto extends ContenuCampagneDto {
  @ApiProperty({ minimum: 1 }) @IsInt() @Min(1) version: number;
}

export class ListCampagnesQueryDto extends PaginationDto {
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() anneeId?: string;
}

export class CampagneDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'uuid' }) filiereId: string;
  @ApiProperty() filiereNom: string;
  @ApiProperty({ format: 'uuid' }) anneeId: string;
  @ApiProperty({ example: '2026-2027' }) anneeLibelle: string;
  @ApiProperty() places: number;
  @ApiProperty({ example: '2026-11-30' }) dateLimite: string;
  @ApiProperty({ nullable: true, type: Number }) fraisDossier: number | null;
  @ApiProperty() version: number;
}

export class PaginatedCampagnesDto {
  @ApiProperty({ type: [CampagneDto] }) data: CampagneDto[];
  @ApiProperty({ type: PaginationMetaDto }) meta: PaginationMetaDto;
}

export class PieceAdmissionDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() libelle: string;
  @ApiProperty() obligatoire: boolean;
}

export class CampagneDetailDto extends CampagneDto {
  @ApiProperty({ type: [PieceAdmissionDto] }) pieces: PieceAdmissionDto[];
  @ApiProperty({
    type: 'object',
    additionalProperties: { type: 'number' },
    description: 'Nombre de candidatures par statut (statuts absents : zéro)',
  })
  compteurs: Partial<Record<StatutCandidature, number>>;
  @ApiProperty({ description: 'Moyenne exigée, sur 10' }) moyenneMinimum: number;
  @ApiProperty({ description: 'Part de l’écrit dans la moyenne, en %' }) poidsEcrit: number;
}

// ── Candidatures ─────────────────────────────────────────────────────────────

class IdentiteCandidatDto {
  @ApiProperty({ maxLength: 100 })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  nom: string;

  @ApiProperty({ maxLength: 100 })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  prenom: string;

  @ApiProperty({ example: '1999-04-12' }) @IsJour() dateNaissance: string;

  @ApiProperty({ example: '+224 620 00 00 00' })
  @Transform(trim)
  @Matches(/^\+?[0-9 .-]{6,25}$/, { message: 'telephone : chiffres, espaces, « + », « . » ou « - » attendus' })
  telephone: string;

  @ApiPropertyOptional({ nullable: true, type: String })
  @Transform(trimOuNul)
  @IsOptional()
  @IsEmail()
  @MaxLength(200)
  email?: string | null;

  @ApiProperty({ maxLength: 200, description: 'Dernier diplôme obtenu' })
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  diplome: string;

  @ApiPropertyOptional({ nullable: true, type: String, maxLength: 200 })
  @Transform(trimOuNul)
  @IsOptional()
  @IsString()
  @MaxLength(200)
  etablissement?: string | null;

  @ApiPropertyOptional({ nullable: true, type: String, maxLength: 100, description: 'Reçu des frais de dossier' })
  @Transform(trimOuNul)
  @IsOptional()
  @IsString()
  @MaxLength(100)
  referencePaiement?: string | null;

  @ApiPropertyOptional({
    description: 'Le candidat accepte que les frais ne soient pas remboursés ; exigé si la campagne en a',
  })
  @IsOptional()
  @Equals(true)
  fraisAcceptes?: true;
}

export class CreerCandidatureDto extends IdentiteCandidatDto {}

/** `fraisAcceptes` : pour des frais ajoutés à la campagne après le dépôt. */
export class ModifierCandidatureDto extends IdentiteCandidatDto {
  @ApiProperty({ minimum: 1 }) @IsInt() @Min(1) version: number;
}

export class ListCandidaturesQueryDto extends PaginationDto {
  @ApiPropertyOptional({ enum: StatutCandidature }) @IsOptional() @IsEnum(StatutCandidature) statut?: StatutCandidature;

  @ApiPropertyOptional({ maxLength: 100, description: 'Nom ou prénom' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  q?: string;

  @ApiPropertyOptional({ enum: ['nom', 'moyenne'], default: 'nom', description: '`moyenne` : la meilleure d’abord' })
  @IsOptional()
  @IsIn(['nom', 'moyenne'])
  tri?: 'nom' | 'moyenne';
}

export class RecevoirPieceDto extends VersionDto {
  @ApiProperty({ format: 'uuid' }) @IsUUID() pieceId: string;
  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Scan facultatif, déposé par POST /fichiers (entity=CandidatureMaster, entityId=la candidature)',
  })
  @IsOptional()
  @IsUUID()
  fichierId?: string;
}

export class RetirerPieceQueryDto extends VersionDto {}

function MotifFacultatif() {
  const regles = [Transform(trimOuNul), IsOptional(), IsString(), MaxLength(500)];
  return (cible: object, cle: string) => regles.forEach((regle) => regle(cible, cle));
}

export class RecevabiliteDto extends VersionDto {
  @ApiProperty() @IsBoolean() recevable: boolean;
  @ApiPropertyOptional({ nullable: true, type: String, description: 'Obligatoire si le dossier est irrecevable' })
  @MotifFacultatif()
  motif?: string | null;
}

/** Au moins une note ; l'autre garde sa valeur. */
export class SaisirNotesDto extends VersionDto {
  @ApiPropertyOptional({ minimum: 0, maximum: 10 })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(10)
  noteEcrit?: number;

  @ApiPropertyOptional({ minimum: 0, maximum: 10 })
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(10)
  noteOral?: number;
}

const DECISIONS = [
  StatutCandidature.ADMISE,
  StatutCandidature.LISTE_ATTENTE,
  StatutCandidature.NON_ADMISE,
] as const;
export type DecisionAdmission = (typeof DECISIONS)[number];

export class DeciderCandidatureDto extends VersionDto {
  @ApiProperty({ enum: DECISIONS }) @IsIn(DECISIONS) decision: DecisionAdmission;
  @ApiPropertyOptional({
    nullable: true,
    type: String,
    description: 'Obligatoire pour refuser un candidat qui a la moyenne, ou absent aux tests',
  })
  @MotifFacultatif()
  motif?: string | null;
}

export class RetirerCandidatureDto extends VersionDto {
  @ApiProperty({ maxLength: 500 })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  motif: string;
}

export class CandidatureDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() nom: string;
  @ApiProperty() prenom: string;
  @ApiProperty({ enum: StatutCandidature }) statut: StatutCandidature;
  @ApiProperty({ nullable: true, type: Number }) moyenne: number | null;
  @ApiProperty() createdAt: Date;
}

export class PaginatedCandidaturesDto {
  @ApiProperty({ type: [CandidatureDto] }) data: CandidatureDto[];
  @ApiProperty({ type: PaginationMetaDto }) meta: PaginationMetaDto;
}

export class PieceSuivieDto extends PieceAdmissionDto {
  @ApiProperty({ nullable: true, type: Date }) recueLe: Date | null;
  @ApiProperty({ nullable: true, type: String, format: 'uuid' }) fichierId: string | null;
}

export class PersonneDto {
  @ApiProperty() nom: string;
  @ApiProperty() prenom: string;
}

export class EvenementCandidatureDto {
  @ApiProperty({ enum: ActionCandidature }) action: ActionCandidature;
  @ApiProperty({ enum: StatutCandidature }) statut: StatutCandidature;
  @ApiProperty({ nullable: true, type: String }) motif: string | null;
  @ApiProperty({ type: PersonneDto }) acteur: PersonneDto;
  @ApiProperty() createdAt: Date;
}

export class CandidatureDetailDto extends CandidatureDto {
  @ApiProperty({ type: CampagneDto }) campagne: CampagneDto;
  @ApiProperty({ example: '1999-04-12' }) dateNaissance: string;
  @ApiProperty() telephone: string;
  @ApiProperty({ nullable: true, type: String }) email: string | null;
  @ApiProperty() diplome: string;
  @ApiProperty({ nullable: true, type: String }) etablissement: string | null;
  @ApiProperty({ nullable: true, type: Date }) fraisAcceptesLe: Date | null;
  @ApiProperty({ nullable: true, type: String }) referencePaiement: string | null;
  @ApiProperty({ nullable: true, type: Number }) noteEcrit: number | null;
  @ApiProperty({ nullable: true, type: Number }) noteOral: number | null;
  @ApiProperty({ nullable: true, type: String }) motif: string | null;
  @ApiProperty() version: number;
  @ApiProperty({ type: [PieceSuivieDto] }) pieces: PieceSuivieDto[];
  @ApiProperty({ type: [String], description: 'Ce qui empêche de déclarer le dossier recevable' }) manques: string[];
  @ApiProperty({ type: [EvenementCandidatureDto] }) journal: EvenementCandidatureDto[];
}
