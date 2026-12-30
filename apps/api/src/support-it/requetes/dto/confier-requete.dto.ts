import { ApiProperty } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';

export class ConfierRequeteDto {
  @ApiProperty({ format: 'uuid', description: 'Technicien, choisi par GET /requetes/:id/techniciens' })
  @IsUUID()
  technicienId: string;
}
