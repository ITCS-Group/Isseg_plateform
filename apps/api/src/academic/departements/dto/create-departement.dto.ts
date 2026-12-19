import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsNotEmpty, IsOptional, IsString, IsUUID, Matches, MaxLength } from 'class-validator';

export class CreateDepartementDto {
  @ApiProperty({
    example: 'SEDU',
    description: 'Code unique du département, en MAJUSCULES (lettres, chiffres, tirets)',
  })
  @IsString()
  @Matches(/^[A-Z0-9][A-Z0-9_-]*$/, {
    message: 'Le code doit être en MAJUSCULES (lettres, chiffres, « - » ou « _ »)',
  })
  @MaxLength(20)
  code: string;

  @ApiProperty({ example: 'Sciences de l\'Éducation' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  nom: string;

  @ApiProperty({ example: 'Département des sciences de l\'éducation' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  description: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'UUID du Personnel désigné directeur (un même Personnel ne dirige qu\'un département)',
  })
  @IsOptional()
  @IsUUID('4')
  directeurId?: string;
}
