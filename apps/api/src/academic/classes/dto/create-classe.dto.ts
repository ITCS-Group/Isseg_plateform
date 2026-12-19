import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, IsUUID, Matches, MaxLength } from 'class-validator';

export class CreateClasseDto {
  @ApiProperty({
    example: 'SEDU-L3-A',
    description: 'Code unique de la classe, en MAJUSCULES (lettres, chiffres, tirets)',
  })
  @IsString()
  @Matches(/^[A-Z0-9][A-Z0-9_-]*$/, {
    message: 'Le code doit être en MAJUSCULES (lettres, chiffres, « - » ou « _ »)',
  })
  @MaxLength(30)
  codeClasse: string;

  @ApiProperty({ example: 'Licence 3 - Section A' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  libelle: string;

  @ApiProperty({
    example: 'L3',
    description: 'Niveau d\'études (texte libre en base, ex. L1, L2, L3, M1, M2)',
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(20)
  niveau: string;

  @ApiProperty({ format: 'uuid', description: 'UUID de la filière de rattachement' })
  @IsUUID('4')
  filiereId: string;
}
