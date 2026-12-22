import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsUUID } from 'class-validator';

export const TYPES_RESYNCHRONISATION = ['UTILISATEUR', 'COURS_CLASSE'] as const;
export type TypeResynchronisation = (typeof TYPES_RESYNCHRONISATION)[number];

export class ResynchroniserMoodleDto {
  @ApiProperty({
    enum: TYPES_RESYNCHRONISATION,
    description:
      'UTILISATEUR : compte puis inscriptions ; COURS_CLASSE : catégorie, comptes, cours, inscriptions',
  })
  @IsIn(TYPES_RESYNCHRONISATION)
  type: TypeResynchronisation;

  @ApiProperty({ format: 'uuid', description: 'UUID du compte ou du cours-classe' })
  @IsUUID()
  id: string;
}

export class ResynchronisationMoodleResponseDto {
  @ApiProperty({ enum: TYPES_RESYNCHRONISATION })
  type: TypeResynchronisation;

  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: 4, description: "Nombre d'événements de synchronisation réémis" })
  evenements: number;
}
