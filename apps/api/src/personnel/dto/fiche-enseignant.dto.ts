import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

const sansEspaces = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/** Remplace la fiche d'enseignant : les deux champs sont toujours fournis. */
export class FicheEnseignantDto {
  @ApiProperty({ example: 'Didactique des mathématiques', maxLength: 150 })
  @Transform(sansEspaces)
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  specialite: string;

  @ApiProperty({
    example: 'Maître-assistant',
    maxLength: 100,
    description: 'Texte libre : la liste officielle des grades reste à fournir par l’ISSEG',
  })
  @Transform(sansEspaces)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  grade: string;
}
