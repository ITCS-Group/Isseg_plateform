import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { StatutValidation } from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { PaginationDto, PaginationMetaDto } from '../../../common/dto/pagination.dto';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export const TEXTE_COURS_MAX = 5000;
export const MOTIF_COURS_MAX = 2000;

export class CreerCoursDto {
  @ApiProperty({
    example: 'SEDU-L3-S1-101',
    description: 'Code unique du cours, en MAJUSCULES (lettres, chiffres, tirets)',
  })
  @Transform(trim)
  @IsString()
  @Matches(/^[A-Z0-9][A-Z0-9_-]*$/, {
    message: 'Le code doit être en MAJUSCULES (lettres, chiffres, « - » ou « _ »)',
  })
  @MaxLength(30)
  codeCours: string;

  @ApiProperty({ example: 'Psychologie de l’éducation', maxLength: 200 })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  titre: string;

  @ApiProperty({ maxLength: TEXTE_COURS_MAX })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(TEXTE_COURS_MAX)
  description: string;

  @ApiProperty({ maxLength: TEXTE_COURS_MAX })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(TEXTE_COURS_MAX)
  objectifsPedagogiques: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Fiche d’enseignant du titulaire (`enseignant.id` de `GET /personnels`). Absent : l’appelant, ' +
      's’il est enseignant ; à la modification, le titulaire actuel.',
  })
  @IsOptional()
  @IsUUID('4')
  enseignantId?: string;
}

/** Remplace tout le contenu du cours, qui repart en validation. */
export class ModifierCoursDto extends CreerCoursDto {
  @ApiProperty({ description: 'Version lue (verrou optimiste)', minimum: 1 })
  @IsInt()
  @Min(1)
  version: number;
}

export const DECISIONS_COURS = [
  StatutValidation.APPROUVE,
  StatutValidation.A_REVISER,
  StatutValidation.REJETE,
] as const;
export type DecisionCours = (typeof DECISIONS_COURS)[number];

export class DeciderCoursDto {
  @ApiProperty({
    enum: DECISIONS_COURS,
    description: 'A_REVISER renvoie le cours au titulaire ; REJETE est définitif',
  })
  @IsIn(DECISIONS_COURS)
  decision: DecisionCours;

  @ApiPropertyOptional({ maxLength: MOTIF_COURS_MAX, description: 'Obligatoire sauf pour APPROUVE' })
  @Transform(trim)
  @ValidateIf((dto: DeciderCoursDto) => dto.decision !== StatutValidation.APPROUVE || dto.motif !== undefined)
  @IsString()
  @IsNotEmpty()
  @MaxLength(MOTIF_COURS_MAX)
  motif?: string;

  @ApiProperty({ description: 'Version lue (verrou optimiste)', minimum: 1 })
  @IsInt()
  @Min(1)
  version: number;
}

export class ListCoursQueryDto extends PaginationDto {
  @ApiPropertyOptional({ description: 'Recherche partielle sur le code ou l’intitulé' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  q?: string;

  @ApiPropertyOptional({ enum: StatutValidation })
  @IsOptional()
  @IsEnum(StatutValidation)
  statut?: StatutValidation;

  @ApiPropertyOptional({ format: 'uuid', description: 'Filtrer par titulaire (fiche d’enseignant)' })
  @IsOptional()
  @IsUUID('4')
  enseignantId?: string;
}

export class TitulaireCoursDto {
  @ApiProperty({ format: 'uuid', description: 'Fiche d’enseignant' }) id: string;
  @ApiProperty() nom: string;
  @ApiProperty() prenom: string;
}

export class CoursResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() codeCours: string;
  @ApiProperty() titre: string;
  @ApiProperty({ enum: StatutValidation }) statutValidation: StatutValidation;
  @ApiProperty({ description: 'Verrou optimiste, à renvoyer avec chaque écriture' }) version: number;
  @ApiProperty({ type: TitulaireCoursDto }) enseignant: TitulaireCoursDto;
  @ApiProperty({ description: 'Classes auxquelles le cours est rattaché' }) nombreClasses: number;
  @ApiProperty() createdAt: Date;
  @ApiProperty() updatedAt: Date;
}

export class DecisionCoursResponseDto {
  @ApiProperty({ enum: StatutValidation }) decision: StatutValidation;
  @ApiProperty({ nullable: true, type: String }) motif: string | null;
  @ApiProperty() dateDecision: Date;
  @ApiProperty() decideurNom: string;
  @ApiProperty() decideurPrenom: string;
}

export class CoursDetailResponseDto extends CoursResponseDto {
  @ApiProperty() description: string;
  @ApiProperty() objectifsPedagogiques: string;
  @ApiProperty({ type: [DecisionCoursResponseDto], description: 'De la plus ancienne à la plus récente' })
  decisions: DecisionCoursResponseDto[];
  @ApiProperty({ description: 'Le compte peut modifier ce cours dans son état actuel' }) modifiable: boolean;
  @ApiProperty({ description: 'Le compte peut décider de ce cours dans son état actuel' }) decidable: boolean;
}

export class PaginatedCoursResponseDto {
  @ApiProperty({ type: [CoursResponseDto] }) data: CoursResponseDto[];
  @ApiProperty({ type: PaginationMetaDto }) meta: PaginationMetaDto;
}
