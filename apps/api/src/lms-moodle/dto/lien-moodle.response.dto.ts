import { ApiProperty } from '@nestjs/swagger';

export class LienMoodleResponseDto {
  @ApiProperty({
    example: 'https://moodle.isseg.edu.gn/course/view.php?name=SEDU-L3-S1-101%2FSEDU-L3-A',
    description: 'Adresse du cours Moodle du cours-classe (nom abrégé encodé)',
  })
  url: string;
}

/**
 * Où en est le cours Moodle d'un cours-classe :
 * - `INACTIF` : la plateforme n'est pas reliée à Moodle ;
 * - `COURS_NON_APPROUVE` : aucun cours Moodle avant l'approbation ;
 * - `NON_DEMANDE` : approuvé, mais jamais envoyé (rattaché avant l'activation) ;
 * - `EN_COURS` : le cours, ou l'inscription de l'enseignant, est en attente ;
 * - `DISPONIBLE` : le cours existe et l'enseignant y est inscrit ;
 * - `ECHEC` : l'un des deux envois a été abandonné, à relancer par un ADMIN ;
 * - `INDETERMINE` : envoyé, mais le résultat n'a pas pu être lu.
 */
export const ETATS_MOODLE = [
  'INACTIF',
  'COURS_NON_APPROUVE',
  'NON_DEMANDE',
  'EN_COURS',
  'DISPONIBLE',
  'ECHEC',
  'INDETERMINE',
] as const;
export type EtatMoodle = (typeof ETATS_MOODLE)[number];

export class EtatMoodleResponseDto {
  @ApiProperty({ enum: ETATS_MOODLE, enumName: 'EtatMoodle' })
  etat: EtatMoodle;

  @ApiProperty({
    type: String,
    nullable: true,
    description: 'Adresse du cours dans Moodle, seulement quand il y est disponible ou probable',
  })
  url: string | null;
}
