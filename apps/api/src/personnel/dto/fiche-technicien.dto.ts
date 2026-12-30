import { ApiProperty } from '@nestjs/swagger';
import { SousServiceIT } from '@prisma/client';
import { IsEnum } from 'class-validator';

export class FicheTechnicienDto {
  @ApiProperty({
    enum: SousServiceIT,
    description: 'Sous-service informatique dont la personne traite les requêtes',
  })
  @IsEnum(SousServiceIT)
  sousService: SousServiceIT;
}
