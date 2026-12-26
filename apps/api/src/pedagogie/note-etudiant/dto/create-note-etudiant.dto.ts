import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsNumber, IsUUID, Max, Min } from 'class-validator';
import { NOTE_MAX, NOTE_MIN } from '../../bareme';

export class CreateNoteEtudiantDto {
  @ApiProperty({ format: 'uuid', description: 'UUID de l’Epreuve concernée' })
  @IsUUID('4')
  epreuveId: string;

  @ApiProperty({ format: 'uuid', description: 'UUID de l’Inscription concernée' })
  @IsUUID('4')
  inscriptionId: string;

  @ApiProperty({ minimum: NOTE_MIN, maximum: NOTE_MAX, description: 'Note brute saisie, sur 20', example: 14.5 })
  @Type(() => Number)
  @IsNumber()
  @Min(NOTE_MIN)
  @Max(NOTE_MAX)
  noteBrute: number;
}
