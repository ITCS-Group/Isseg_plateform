import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ActionMemoire, QualiteJury, StatutMemoire, TypePieceMemoire } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsEnum,
  IsIn,
  IsInt,
  IsISO8601,
  IsNotEmpty,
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

const texte = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : value;
const paragraphe = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class VersionMemoireDto {
  @ApiProperty({ minimum: 1, description: 'Version lue (verrou optimiste)' })
  @IsInt()
  @Min(1)
  version: number;
}

class SujetDto {
  @ApiProperty({ minLength: 10, maxLength: 400 })
  @Transform(texte)
  @IsString()
  @MinLength(10)
  @MaxLength(400)
  sujet: string;

  @ApiPropertyOptional({ maxLength: 5000 })
  @IsOptional()
  @Transform(paragraphe)
  @IsString()
  @IsNotEmpty()
  @MaxLength(5000)
  problematique?: string;

  @ApiPropertyOptional({ maxLength: 150, description: 'Souhait ; l’encadrant est désigné à la validation' })
  @IsOptional()
  @Transform(texte)
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  encadrantSouhaite?: string;
}

export class ProposerMemoireDto extends SujetDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Saisie pour un étudiant (rôles de gestion). Absent : l’étudiant connecté.',
  })
  @IsOptional()
  @IsUUID()
  etudiantId?: string;
}

/** Remplace le sujet, la problématique et le souhait : un champ facultatif absent est effacé. */
export class ModifierMemoireDto extends SujetDto {
  @ApiProperty({ minimum: 1 })
  @IsInt()
  @Min(1)
  version: number;

  @ApiPropertyOptional({ maxLength: 1000, description: 'Obligatoire une fois le sujet validé' })
  @IsOptional()
  @Transform(paragraphe)
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  motif?: string;
}

export class DeciderSujetDto extends VersionMemoireDto {
  @ApiProperty({ enum: ['VALIDE', 'REFUSE'] })
  @IsIn(['VALIDE', 'REFUSE'])
  decision: 'VALIDE' | 'REFUSE';

  @ApiPropertyOptional({ format: 'uuid', description: 'Fiche du personnel ; obligatoire pour valider' })
  @ValidateIf((dto: DeciderSujetDto) => dto.decision === 'VALIDE' || dto.encadrantId !== undefined)
  @IsUUID(undefined, { message: 'encadrantId : obligatoire pour valider un sujet' })
  encadrantId?: string;

  @ApiPropertyOptional({ maxLength: 200, description: 'Co-encadrant extérieur : nom et organisme' })
  @IsOptional()
  @Transform(texte)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  coEncadrant?: string;

  @ApiPropertyOptional({ maxLength: 1000, description: 'Obligatoire pour refuser' })
  @ValidateIf((dto: DeciderSujetDto) => dto.decision === 'REFUSE' || dto.motif !== undefined)
  @Transform(paragraphe)
  @IsString()
  @IsNotEmpty({ message: 'motif : obligatoire pour refuser un sujet' })
  @MaxLength(1000)
  motif?: string;
}

export class ChangerEncadrementDto extends VersionMemoireDto {
  @ApiProperty({ format: 'uuid', description: 'Fiche du personnel' })
  @IsUUID()
  encadrantId: string;

  @ApiPropertyOptional({ maxLength: 200, description: 'Absent : plus de co-encadrant' })
  @IsOptional()
  @Transform(texte)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  coEncadrant?: string;

  @ApiProperty({ maxLength: 1000 })
  @Transform(paragraphe)
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  motif: string;
}

export class DeposerManuscritDto extends VersionMemoireDto {
  @ApiProperty({
    format: 'uuid',
    description: 'Fichier déposé par vous avec entity=Memoire et entityId=identifiant du mémoire',
  })
  @IsUUID()
  fichierId: string;
}

export class AvisEncadrantDto extends VersionMemoireDto {
  @ApiProperty({
    enum: ['FAVORABLE', 'CORRECTIONS'],
    description: 'FAVORABLE : soutenance autorisée. CORRECTIONS : le manuscrit est à reprendre.',
  })
  @IsIn(['FAVORABLE', 'CORRECTIONS'])
  avis: 'FAVORABLE' | 'CORRECTIONS';

  @ApiPropertyOptional({ maxLength: 2000, description: 'Obligatoire pour demander des corrections' })
  @ValidateIf((dto: AvisEncadrantDto) => dto.avis !== 'FAVORABLE' || dto.motif !== undefined)
  @Transform(paragraphe)
  @IsString()
  @IsNotEmpty({ message: 'motif : obligatoire pour demander des corrections' })
  @MaxLength(2000)
  motif?: string;
}

export class MembreJurySaisiDto {
  @ApiProperty({ enum: QualiteJury })
  @IsEnum(QualiteJury)
  qualite: QualiteJury;

  @ApiPropertyOptional({ format: 'uuid', description: 'Membre de l’ISSEG : sa fiche du personnel' })
  @IsOptional()
  @IsUUID()
  personnelId?: string;

  @ApiPropertyOptional({ maxLength: 200, description: 'Membre extérieur : nom et organisme' })
  @IsOptional()
  @Transform(texte)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  nomExterne?: string;
}

export class ProgrammerSoutenanceDto extends VersionMemoireDto {
  @ApiProperty({ example: '2027-07-12T09:00:00Z', description: 'Date et heure, avec fuseau' })
  @Matches(/T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/, {
    message: 'dateSoutenance : date et heure avec fuseau attendues (ex. 2027-07-12T09:00:00Z)',
  })
  @IsISO8601({ strict: true })
  dateSoutenance: string;

  @ApiProperty({ maxLength: 200 })
  @Transform(texte)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  lieu: string;

  @ApiProperty({ type: [MembreJurySaisiDto] })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => MembreJurySaisiDto)
  jury: MembreJurySaisiDto[];
}

export class SaisirResultatDto extends VersionMemoireDto {
  @ApiProperty({ enum: ['ADMIS', 'AJOURNE'] })
  @IsIn(['ADMIS', 'AJOURNE'])
  resultat: 'ADMIS' | 'AJOURNE';

  @ApiProperty({ format: 'uuid', description: 'Procès-verbal signé, déposé par vous pour ce mémoire' })
  @IsUUID()
  fichierId: string;

  @ApiPropertyOptional({ maxLength: 2000, description: 'Obligatoire pour un ajournement' })
  @ValidateIf((dto: SaisirResultatDto) => dto.resultat === 'AJOURNE' || dto.motif !== undefined)
  @Transform(paragraphe)
  @IsString()
  @IsNotEmpty({ message: 'motif : obligatoire pour un ajournement' })
  @MaxLength(2000)
  motif?: string;
}

export class AbandonnerMemoireDto extends VersionMemoireDto {
  @ApiProperty({ maxLength: 1000 })
  @Transform(paragraphe)
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  motif: string;
}

export class ListMemoiresQueryDto extends PaginationDto {
  @ApiPropertyOptional({ enum: StatutMemoire })
  @IsOptional()
  @IsEnum(StatutMemoire)
  statut?: StatutMemoire;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  anneeId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  filiereId?: string;

  @ApiPropertyOptional({ maxLength: 100, description: 'Partie du sujet (accents et casse ignorés)' })
  @IsOptional()
  @Transform(texte)
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  q?: string;
}

export class RepertoireSujetsQueryDto extends PaginationDto {
  @ApiPropertyOptional({ maxLength: 100, description: 'Partie du sujet (accents et casse ignorés)' })
  @IsOptional()
  @Transform(texte)
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  q?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  filiereId?: string;
}

export class SujetsProchesQueryDto {
  @ApiProperty({ minLength: 10, maxLength: 400 })
  @Transform(texte)
  @IsString()
  @MinLength(10)
  @MaxLength(400)
  sujet: string;
}

// ── Réponses ────────────────────────────────────────────────────────────────

/** Entrée du répertoire des sujets : aucun nom d'étudiant. */
export class SujetRepertoireDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() sujet: string;
  @ApiProperty() annee: string;
  @ApiProperty() filiere: string;
  @ApiProperty({ enum: StatutMemoire }) statut: StatutMemoire;
}

export class SujetProcheDto {
  @ApiProperty() sujet: string;
  @ApiProperty() annee: string;
  @ApiProperty() filiere: string;
  @ApiProperty({ enum: ['MEMOIRE', 'BIBLIOTHEQUE'], description: 'Mémoire suivi ici, ou déposé à la Bibliothèque' })
  source: 'MEMOIRE' | 'BIBLIOTHEQUE';
  @ApiProperty({ description: 'Ressemblance, en % (100 : mêmes mots)' }) ressemblance: number;
}

export class PersonneMemoireDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() nom: string;
  @ApiProperty() prenom: string;
}

export class EtudiantMemoireDto extends PersonneMemoireDto {
  @ApiProperty({ nullable: true, type: String }) matricule: string | null;
}

export class MemoireDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() sujet: string;
  @ApiProperty({ enum: StatutMemoire }) statut: StatutMemoire;
  @ApiProperty() tour: number;
  @ApiProperty() version: number;
  @ApiProperty() annee: string;
  @ApiProperty() filiere: string;
  @ApiProperty({ type: EtudiantMemoireDto }) etudiant: EtudiantMemoireDto;
  @ApiProperty({ nullable: true, type: PersonneMemoireDto }) encadrant: PersonneMemoireDto | null;
  @ApiProperty({ nullable: true, type: Date }) dateSoutenance: Date | null;
  @ApiProperty() creeLe: Date;
}

export class MembreJuryDto {
  @ApiProperty({ enum: QualiteJury }) qualite: QualiteJury;
  @ApiProperty() nom: string;
  @ApiProperty() externe: boolean;
  @ApiPropertyOptional({
    format: 'uuid',
    nullable: true,
    type: String,
    description: 'Fiche du personnel, null pour un membre extérieur. Absent pour l’étudiant',
  })
  personnelId?: string | null;
}

export class PieceMemoireDto {
  @ApiProperty({ format: 'uuid' }) fichierId: string;
  @ApiProperty({ enum: TypePieceMemoire }) type: TypePieceMemoire;
  @ApiProperty() tour: number;
  @ApiProperty() nomOriginal: string;
  @ApiProperty() taille: number;
  @ApiProperty() ajouteeLe: Date;
}

export class EtapeMemoireDto {
  @ApiProperty({ enum: ActionMemoire }) action: ActionMemoire;
  @ApiProperty({ enum: StatutMemoire }) statut: StatutMemoire;
  @ApiProperty() tour: number;
  @ApiProperty({ nullable: true, type: String }) motif: string | null;
  @ApiProperty() date: Date;
  @ApiPropertyOptional({ format: 'uuid', description: 'Absent pour l’étudiant' }) acteurId?: string;
}

export class MemoireDetailDto extends MemoireDto {
  @ApiProperty({ description: 'Vrai si le compte appelant est l’encadrant : lui seul rend l’avis' })
  estEncadrant: boolean;
  @ApiProperty({ nullable: true, type: String }) problematique: string | null;
  @ApiProperty({ nullable: true, type: String }) encadrantSouhaite: string | null;
  @ApiProperty({ nullable: true, type: String }) coEncadrant: string | null;
  @ApiProperty({ nullable: true, type: String }) lieuSoutenance: string | null;
  @ApiProperty({ type: [MembreJuryDto], description: 'Jury de la dernière séance programmée' })
  jury: MembreJuryDto[];
  @ApiProperty({ type: [PieceMemoireDto] }) pieces: PieceMemoireDto[];
  @ApiProperty({ type: [EtapeMemoireDto] }) historique: EtapeMemoireDto[];
}

export class PaginatedMemoiresDto {
  @ApiProperty({ type: [MemoireDto] }) data: MemoireDto[];
  @ApiProperty({ type: PaginationMetaDto }) meta: PaginationMetaDto;
}

export class PaginatedSujetsDto {
  @ApiProperty({ type: [SujetRepertoireDto] }) data: SujetRepertoireDto[];
  @ApiProperty({ type: PaginationMetaDto }) meta: PaginationMetaDto;
}
