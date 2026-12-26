import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsNumber, IsOptional, IsString, Max, Min } from 'class-validator';
import { NOTE_MAX, NOTE_MIN } from '../../bareme';

export class UpdateNoteEtudiantDto {
  @ApiProperty({ minimum: NOTE_MIN, maximum: NOTE_MAX, description: 'Nouvelle note brute, sur 20', example: 15 })
  @Type(() => Number)
  @IsNumber()
  @Min(NOTE_MIN)
  @Max(NOTE_MAX)
  noteBrute: number;

  @ApiPropertyOptional({ description: 'Motif de la modification', example: 'Erreur de saisie corrigée' })
  @IsOptional()
  @IsString()
  motif?: string;
}
