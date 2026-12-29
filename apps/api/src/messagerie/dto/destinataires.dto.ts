import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsString, MaxLength, MinLength } from 'class-validator';
import { PaginationDto, PaginationMetaDto } from '../../common/dto/pagination.dto';

export class RechercheDestinatairesQueryDto extends PaginationDto {
  @ApiProperty({
    minLength: 2,
    maxLength: 100,
    example: 'mamadou bah',
    description: 'Mots du nom, du prénom, du poste ou du département, dans n’importe quel ordre, avec ou sans accents',
  })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  q: string;
}

/** Le strict nécessaire pour reconnaître un collègue : ni e-mail, ni matricule. */
export class DestinatairePossibleDto {
  @ApiProperty({ format: 'uuid', description: 'À reprendre dans destinataireIds' }) id: string;
  @ApiProperty() nom: string;
  @ApiProperty() prenom: string;
  @ApiProperty() poste: string;
  @ApiProperty({ nullable: true, type: String, description: 'Nom du département de rattachement' })
  departement: string | null;
}

export class PaginatedDestinatairesDto {
  @ApiProperty({ type: [DestinatairePossibleDto] }) data: DestinatairePossibleDto[];
  @ApiProperty({ type: PaginationMetaDto }) meta: PaginationMetaDto;
}
