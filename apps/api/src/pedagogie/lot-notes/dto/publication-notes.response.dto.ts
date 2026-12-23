import { ApiProperty } from '@nestjs/swagger';
import { SessionNotes, TypeEpreuve } from '@prisma/client';
import { PaginationMetaDto } from '../../../common/dto/pagination.dto';
import { LotNotesResponseDto } from './lot-notes.response.dto';

export class NotePublieeResponseDto {
  @ApiProperty({ enum: TypeEpreuve })
  epreuveType: TypeEpreuve;

  @ApiProperty({ description: 'Note brute sur 20', example: 14.5 })
  note: number;
}

export class EtudiantDepotResponseDto {
  @ApiProperty({ format: 'uuid' })
  etudiantId: string;

  @ApiProperty({ nullable: true, type: String, description: 'Matricule ISSEG' })
  matricule: string | null;

  @ApiProperty({
    nullable: true,
    type: String,
    description: 'Identifiant National Étudiant (Parcoursup)',
  })
  ine: string | null;

  @ApiProperty()
  nom: string;

  @ApiProperty()
  prenom: string;

  @ApiProperty({
    description: 'Mise à disposition des notes à l’étudiant (publication)',
  })
  misADispositionLe: Date;

  @ApiProperty({
    nullable: true,
    type: Date,
    description: 'Première consultation par l’étudiant (preuve de communication) ; nulle sinon',
  })
  consulteLe: Date | null;

  @ApiProperty({ type: [NotePublieeResponseDto] })
  notes: NotePublieeResponseDto[];
}

export class DepotLotNotesResponseDto {
  @ApiProperty({ type: LotNotesResponseDto })
  lot: LotNotesResponseDto;

  @ApiProperty({
    type: [EtudiantDepotResponseDto],
    description: 'Étudiants du lot, par nom puis prénom',
  })
  data: EtudiantDepotResponseDto[];

  @ApiProperty({ type: PaginationMetaDto })
  meta: PaginationMetaDto;
}

export class ResultatLotResponseDto {
  @ApiProperty({ format: 'uuid' })
  lotId: string;

  @ApiProperty({ example: 'SEDU-L3-S1-101' })
  coursCode: string;

  @ApiProperty()
  coursTitre: string;

  @ApiProperty({ example: '2026-2027' })
  anneeLibelle: string;

  @ApiProperty({ enum: SessionNotes })
  session: SessionNotes;

  @ApiProperty({ description: 'Date de publication' })
  publieLe: Date;

  @ApiProperty({
    description: 'Première consultation (renseignée par cette lecture si elle est la première)',
  })
  consulteLe: Date;

  @ApiProperty({ type: [NotePublieeResponseDto] })
  notes: NotePublieeResponseDto[];
}

export class PaginatedResultatsResponseDto {
  @ApiProperty({
    type: [ResultatLotResponseDto],
    description: 'Lots publiés, les plus récents d’abord',
  })
  data: ResultatLotResponseDto[];

  @ApiProperty({ type: PaginationMetaDto })
  meta: PaginationMetaDto;
}
