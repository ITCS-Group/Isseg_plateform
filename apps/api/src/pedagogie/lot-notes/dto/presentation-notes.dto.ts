import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ReponsePresentationNotes } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsIn, IsNotEmpty, IsString, MaxLength, ValidateIf } from 'class-validator';

/** Longueur maximale d'un motif de contestation ou d'un traitement. */
export const TEXTE_PRESENTATION_MAX = 2000;

/** Réponses qu'un étudiant peut donner (SANS_REACTION et EN_ATTENTE sont posées par le système). */
export const REPONSES_ETUDIANT = [
  ReponsePresentationNotes.VALIDE,
  ReponsePresentationNotes.CONTESTE,
] as const;

const retirerEspaces = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class RepondrePresentationDto {
  @ApiProperty({
    enum: REPONSES_ETUDIANT,
    description: 'VALIDE : l’étudiant valide ses notes. CONTESTE : il les conteste (motif obligatoire).',
  })
  @IsIn(REPONSES_ETUDIANT)
  reponse: (typeof REPONSES_ETUDIANT)[number];

  @ApiPropertyOptional({
    maxLength: TEXTE_PRESENTATION_MAX,
    description:
      'Motif de la contestation, obligatoire pour CONTESTE. Ignoré pour VALIDE (contrôlé seulement ' +
      's’il est renseigné).',
  })
  @Transform(retirerEspaces)
  @ValidateIf(
    (dto: RepondrePresentationDto) =>
      dto.reponse === ReponsePresentationNotes.CONTESTE || (dto.motif !== undefined && dto.motif !== ''),
  )
  @IsString()
  @IsNotEmpty({ message: 'Une contestation doit être motivée.' })
  @MaxLength(TEXTE_PRESENTATION_MAX)
  motif?: string;
}

export class TraiterContestationDto {
  @ApiProperty({
    maxLength: TEXTE_PRESENTATION_MAX,
    description: 'Réponse écrite de l’enseignant à la contestation, communiquée à l’étudiant.',
  })
  @Transform(retirerEspaces)
  @IsString()
  @IsNotEmpty()
  @MaxLength(TEXTE_PRESENTATION_MAX)
  traitement: string;
}
