import { ApiProperty } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';

/** Désignation du chef d'une section académique. */
export class DesignerChefSectionDto {
  @ApiProperty({
    format: 'uuid',
    description: 'UUID de la fiche du personnel désignée (elle doit être active)',
  })
  @IsUUID('4')
  personnelId: string;
}
