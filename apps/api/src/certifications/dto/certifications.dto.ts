import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { StatutDocumentGenere } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEmail,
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
  type ValidationOptions,
} from 'class-validator';
import { PaginationDto, PaginationMetaDto } from '../../common/dto/pagination.dto';
import { dateExiste } from '../../emploi-du-temps/horaires';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
/** Un champ facultatif laissé vide vaut « absent ». */
const trimOuNul = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() || null : value;

/** Date réelle au format AAAA-MM-JJ, sans heure ni fuseau. */
function IsJour(options?: ValidationOptions) {
  return (cible: object, propertyName: string): void => {
    registerDecorator({
      name: 'isJour',
      target: cible.constructor,
      propertyName,
      options: { message: '$property : date attendue au format AAAA-MM-JJ', ...options },
      validator: { validate: (valeur: unknown) => typeof valeur === 'string' && dateExiste(valeur) },
    });
  };
}

export class VersionDto {
  @ApiProperty({ minimum: 1, description: 'Version lue (verrou optimiste)' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  version: number;
}

// ── Sessions ─────────────────────────────────────────────────────────────────

export class CreerSessionDto {
  @ApiProperty({ maxLength: 300, example: 'Administration scolaire' })
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(300)
  intitule: string;

  @ApiProperty({ example: '2027-01-11' }) @IsJour() dateDebut: string;
  @ApiProperty({ example: '2027-09-30' }) @IsJour() dateFin: string;

  @ApiPropertyOptional({
    nullable: true,
    type: Number,
    minimum: 1,
    maximum: 100,
    description: 'Assiduité exigée pour réussir, en % ; nulle : aucune',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  assiduiteMinimum?: number | null;
}

export class ModifierSessionDto extends CreerSessionDto {
  @ApiProperty({ minimum: 1 }) @IsInt() @Min(1) version: number;
}

export class ListSessionsQueryDto extends PaginationDto {
  @ApiPropertyOptional({ maxLength: 100 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  q?: string;
}

export class SessionDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() intitule: string;
  @ApiProperty({ example: '2027-01-11' }) dateDebut: string;
  @ApiProperty({ example: '2027-09-30' }) dateFin: string;
  @ApiProperty({ nullable: true, type: Number }) assiduiteMinimum: number | null;
  @ApiProperty() version: number;
  @ApiProperty() participants: number;
}

export class PaginatedSessionsDto {
  @ApiProperty({ type: [SessionDto] }) data: SessionDto[];
  @ApiProperty({ type: PaginationMetaDto }) meta: PaginationMetaDto;
}

export class JourneeDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ example: '2027-01-11' }) date: string;
  @ApiProperty({ description: 'Participants dont la présence est relevée' }) relevees: number;
  @ApiProperty() presents: number;
}

export class SessionDetailDto extends SessionDto {
  @ApiProperty({ type: [JourneeDto], description: '100 au plus' }) journees: JourneeDto[];
  @ApiProperty() reussites: number;
  @ApiProperty({ description: 'Réussites sans certificat en vigueur' }) certificatsADemander: number;
  @ApiProperty({ description: 'Faux tant que l’ADMIN n’a pas créé le registre CERTIFICATS_CIP' })
  registreDisponible: boolean;
}

// ── Journées et présences ────────────────────────────────────────────────────

export class AjouterJourneesDto {
  @ApiProperty({ type: [String], example: ['2027-01-11', '2027-01-12'] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(31)
  @ArrayUnique()
  @IsJour({ each: true, message: 'dates : dates attendues au format AAAA-MM-JJ' })
  dates: string[];
}

export class PresenceSaisieDto {
  @ApiProperty({ format: 'uuid' }) @IsUUID() participantId: string;
  @ApiProperty() @IsBoolean() present: boolean;
}

export class RelevePresencesDto {
  @ApiProperty({ type: [PresenceSaisieDto], description: '100 au plus ; les autres participants ne changent pas' })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ArrayUnique((p: PresenceSaisieDto) => p?.participantId)
  @ValidateNested({ each: true })
  @Type(() => PresenceSaisieDto)
  presences: PresenceSaisieDto[];
}

export class PresenceDto {
  @ApiProperty({ format: 'uuid' }) participantId: string;
  @ApiProperty() nom: string;
  @ApiProperty() prenom: string;
  @ApiProperty({ nullable: true, type: Boolean, description: 'Nul : pas encore relevée' }) present: boolean | null;
  @ApiProperty({ description: 'Résultat prononcé : la présence ne change plus' }) fige: boolean;
}

export class PaginatedPresencesDto {
  @ApiProperty({ type: [PresenceDto] }) data: PresenceDto[];
  @ApiProperty({ type: PaginationMetaDto }) meta: PaginationMetaDto;
}

// ── Participants ─────────────────────────────────────────────────────────────

export class CreerParticipantDto {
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

  @ApiProperty({ example: '1990-05-14' }) @IsJour() dateNaissance: string;

  @ApiPropertyOptional({ nullable: true, type: String, example: '+224 620 00 00 00' })
  @Transform(trimOuNul)
  @IsOptional()
  @Matches(/^\+?[0-9 .-]{6,25}$/, { message: 'telephone : chiffres, espaces, « + », « . » ou « - » attendus' })
  telephone?: string | null;

  @ApiPropertyOptional({ nullable: true, type: String })
  @Transform(trimOuNul)
  @IsOptional()
  @IsEmail()
  @MaxLength(200)
  email?: string | null;

  @ApiPropertyOptional({ nullable: true, type: String, maxLength: 200 })
  @Transform(trimOuNul)
  @IsOptional()
  @IsString()
  @MaxLength(200)
  etablissement?: string | null;
}

export class ModifierParticipantDto extends CreerParticipantDto {
  @ApiProperty({ minimum: 1 }) @IsInt() @Min(1) version: number;
}

const RESULTATS = ['EN_ATTENTE', 'REUSSI', 'NON_REUSSI'] as const;
export type FiltreResultat = (typeof RESULTATS)[number];

export class ListParticipantsQueryDto extends PaginationDto {
  @ApiPropertyOptional({ maxLength: 100, description: 'Nom ou prénom' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  q?: string;

  @ApiPropertyOptional({ enum: RESULTATS }) @IsOptional() @IsIn(RESULTATS) resultat?: FiltreResultat;
}

export class PrononcerResultatDto extends VersionDto {
  @ApiProperty() @IsBoolean() reussi: boolean;

  @ApiPropertyOptional({ nullable: true, type: String, description: 'Obligatoire pour un échec' })
  @Transform(trimOuNul)
  @IsOptional()
  @IsString()
  @MaxLength(500)
  motif?: string | null;
}

export class AssiduiteDto {
  @ApiProperty() journees: number;
  @ApiProperty() relevees: number;
  @ApiProperty() presents: number;
  @ApiProperty({ nullable: true, type: Number, description: 'En %, arrondi à l’entier inférieur' }) taux: number | null;
}

/** Dernier certificat demandé pour un participant. */
export class CertificatDto {
  @ApiProperty({ format: 'uuid', description: 'Document (GET /documents/:id)' }) documentId: string;
  @ApiProperty({ example: 'CIP-2027-00001' }) numero: string;
  @ApiProperty({ enum: StatutDocumentGenere }) statut: StatutDocumentGenere;
  @ApiProperty({ nullable: true, type: String, format: 'uuid', description: 'PDF, une fois généré' })
  fichierId: string | null;
  @ApiProperty({ nullable: true, type: Date }) revoqueLe: Date | null;
}

export class ParticipantDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'uuid' }) sessionId: string;
  @ApiProperty() nom: string;
  @ApiProperty() prenom: string;
  @ApiProperty({ example: '1990-05-14' }) dateNaissance: string;
  @ApiProperty({ nullable: true, type: String }) telephone: string | null;
  @ApiProperty({ nullable: true, type: String }) email: string | null;
  @ApiProperty({ nullable: true, type: String }) etablissement: string | null;
  @ApiProperty({ nullable: true, type: Boolean, description: 'Nul : pas encore prononcé' }) reussi: boolean | null;
  @ApiProperty({ nullable: true, type: String }) motif: string | null;
  @ApiProperty({ nullable: true, type: Date }) decideLe: Date | null;
  @ApiProperty() version: number;
  @ApiProperty({ type: AssiduiteDto }) assiduite: AssiduiteDto;
  @ApiProperty({ nullable: true, type: String, description: 'Ce qui empêche de prononcer la réussite' })
  obstacle: string | null;
  @ApiProperty({ nullable: true, type: CertificatDto }) certificat: CertificatDto | null;
}

export class PaginatedParticipantsDto {
  @ApiProperty({ type: [ParticipantDto] }) data: ParticipantDto[];
  @ApiProperty({ type: PaginationMetaDto }) meta: PaginationMetaDto;
}

export class CertificatsDemandesDto {
  @ApiProperty({ description: 'Certificats demandés par cet appel (50 au plus)' }) demandes: number;
  @ApiProperty({ description: 'Réussites encore sans certificat : rappeler la route' }) restants: number;
}
