import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { SessionNotes } from '@prisma/client';
import { IsEnum, IsOptional, IsUUID } from 'class-validator';

export class CreateLotNotesDto {
  @ApiProperty({ format: 'uuid', description: 'UUID du CoursClasse dont les notes forment le lot' })
  @IsUUID('4')
  coursClasseId: string;

  @ApiProperty({ format: 'uuid', description: 'UUID de l’année universitaire des notes' })
  @IsUUID('4')
  anneeId: string;

  @ApiPropertyOptional({
    enum: SessionNotes,
    default: SessionNotes.NORMALE,
    description:
      'Session du lot : RATTRAPAGE regroupe les épreuves de rattrapage, NORMALE toutes les autres',
  })
  @IsOptional()
  @IsEnum(SessionNotes)
  session?: SessionNotes;
}
