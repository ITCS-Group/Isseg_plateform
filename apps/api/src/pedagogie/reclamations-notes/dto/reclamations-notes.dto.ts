import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { StatutReclamationNotes } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsIn, IsEnum, IsInt, IsNotEmpty, IsOptional, IsString, IsUUID, MaxLength, Min } from 'class-validator';
import { PaginationDto } from '../../../common/dto/pagination.dto';

/** Longueur maximale d'un motif de réclamation ou de décision. */
export const MOTIF_RECLAMATION_MAX = 2000;

/** Décisions possibles sur une réclamation (DEPOSEE n'en est pas une). */
export const DECISIONS_RECLAMATION = [StatutReclamationNotes.FONDEE, StatutReclamationNotes.NON_FONDEE] as const;
export type DecisionReclamation = (typeof DECISIONS_RECLAMATION)[number];

const sansEspacesAutour = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class CreerReclamationNotesDto {
  @ApiProperty({ format: 'uuid', description: 'Lot publié sur lequel porte la réclamation' })
  @IsUUID('4')
  lotId: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Note visée (NoteEtudiant de l’étudiant dans ce lot) ; absente : le lot entier',
  })
  @IsOptional()
  @IsUUID('4')
  noteId?: string;

  @ApiProperty({ maxLength: MOTIF_RECLAMATION_MAX, description: 'Motif de la réclamation (obligatoire)' })
  @Transform(sansEspacesAutour)
  @IsString()
  @IsNotEmpty({ message: 'Le motif de la réclamation est obligatoire.' })
  @MaxLength(MOTIF_RECLAMATION_MAX)
  motif: string;
}

export class DeciderReclamationNotesDto {
  @ApiProperty({
    enum: DECISIONS_RECLAMATION,
    description:
      'FONDEE : réclamation reconnue, la note ne change que par une correction formelle (N-06). ' +
      'NON_FONDEE : réclamation rejetée.',
  })
  @IsIn(DECISIONS_RECLAMATION)
  decision: DecisionReclamation;

  @ApiProperty({ maxLength: MOTIF_RECLAMATION_MAX, description: 'Motif de la décision (obligatoire)' })
  @Transform(sansEspacesAutour)
  @IsString()
  @IsNotEmpty({ message: 'Le motif de la décision est obligatoire.' })
  @MaxLength(MOTIF_RECLAMATION_MAX)
  motif: string;

  @ApiProperty({
    minimum: 1,
    description: 'Version de la réclamation lue par l’appelant (verrou optimiste) : 409 si elle a changé.',
  })
  @IsInt()
  @Min(1)
  version: number;
}

export class ListReclamationsNotesQueryDto extends PaginationDto {
  @ApiPropertyOptional({ enum: StatutReclamationNotes, description: 'Filtrer par statut (DEPOSEE : à instruire)' })
  @IsOptional()
  @IsEnum(StatutReclamationNotes)
  statut?: StatutReclamationNotes;

  @ApiPropertyOptional({ format: 'uuid', description: 'Filtrer par lot de notes' })
  @IsOptional()
  @IsUUID('4')
  lotId?: string;
}
