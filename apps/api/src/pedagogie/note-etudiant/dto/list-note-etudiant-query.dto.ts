import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsUUID } from 'class-validator';
import { PaginationDto } from '../../../common/dto/pagination.dto';

export class ListNoteEtudiantQueryDto extends PaginationDto {
  @ApiPropertyOptional({ format: 'uuid', description: 'Filtrer par UUID d’Epreuve' })
  @IsOptional()
  @IsUUID('4')
  epreuveId?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Filtrer par UUID d’Inscription' })
  @IsOptional()
  @IsUUID('4')
  inscriptionId?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      'Filtrer par UUID de LotNotes : les notes du cours-classe, de l’année et de la session du ' +
      'lot, triées par étudiant. N’élargit pas la portée de lecture de l’appelant ; liste vide ' +
      'pour un lot inconnu ou hors de cette portée.',
  })
  @IsOptional()
  @IsUUID('4')
  lotId?: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description:
      "Filtrer par UUID d'Enseignant (Enseignant.id). Ignoré et remplacé par l'enseignant " +
      "courant si l'appelant a le rôle ENSEIGNANT (ne permet jamais de consulter les notes " +
      "des cours d'un autre enseignant).",
  })
  @IsOptional()
  @IsUUID('4')
  enseignantId?: string;
}
