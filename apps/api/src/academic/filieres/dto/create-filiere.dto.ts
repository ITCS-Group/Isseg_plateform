import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNotEmpty, IsOptional, IsString, IsUUID, Matches, MaxLength } from 'class-validator';

export class CreateFiliereDto {
  @ApiProperty({
    example: 'SEDU-LIC',
    description: 'Code unique de la filière, en MAJUSCULES (lettres, chiffres, tirets)',
  })
  @IsString()
  @Matches(/^[A-Z0-9][A-Z0-9_-]*$/, {
    message: 'Le code doit être en MAJUSCULES (lettres, chiffres, « - » ou « _ »)',
  })
  @MaxLength(30)
  code: string;

  @ApiProperty({ example: 'Licence en Sciences de l\'Éducation' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  nom: string;

  @ApiPropertyOptional({ example: 'Parcours licence du département SEDU' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  description?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'UUID du département de rattachement' })
  @IsOptional()
  @IsUUID('4')
  departementId?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'UUID de la section académique de rattachement (facultatif) ; elle doit appartenir au ' +
      'département indiqué dans departementId',
  })
  @IsOptional()
  @IsUUID('4')
  sectionId?: string;
}
