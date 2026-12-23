import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { DecisionCircuitNotes } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsEnum, IsInt, IsNotEmpty, IsString, MaxLength, Min, ValidateIf } from 'class-validator';

/** Longueur maximale d'un motif de décision. */
export const MOTIF_DECISION_MAX = 2000;

export class DeciderLotNotesDto {
  @ApiProperty({
    enum: DecisionCircuitNotes,
    description:
      'APPROUVE : passage à l’étape suivante (à la saisie enseignant : soumission du lot). ' +
      'REJETE : retour à la saisie enseignant. RENVOYE : retour à l’étape précédente.',
  })
  @IsEnum(DecisionCircuitNotes)
  decision: DecisionCircuitNotes;

  @ApiPropertyOptional({
    maxLength: MOTIF_DECISION_MAX,
    description: 'Motif, obligatoire pour un rejet ou un renvoi (REGLES § 2 règle 4).',
  })
  // Facultatif pour une approbation ; obligatoire et non vide (espaces
  // retirés) pour un rejet ou un renvoi.
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @ValidateIf((dto: DeciderLotNotesDto) => dto.decision !== DecisionCircuitNotes.APPROUVE || dto.motif !== undefined)
  @IsString()
  @IsNotEmpty({ message: 'Un motif est obligatoire pour un rejet ou un renvoi.' })
  @MaxLength(MOTIF_DECISION_MAX)
  motif?: string;

  @ApiProperty({
    minimum: 1,
    description:
      'Version du lot lue par l’appelant (verrou optimiste) : la décision est refusée (409) si le ' +
      'lot a changé entre-temps.',
  })
  @IsInt()
  @Min(1)
  version: number;
}

