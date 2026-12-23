import { ApiProperty } from '@nestjs/swagger';
import { ReponsePresentationNotes, SessionNotes } from '@prisma/client';
import { PaginationMetaDto } from '../../../common/dto/pagination.dto';
import { LotNotesResponseDto } from './lot-notes.response.dto';
import { NotePublieeResponseDto } from './publication-notes.response.dto';

export class ReponsePresentationResponseDto {
  @ApiProperty({ format: 'uuid' })
  reponseId: string;

  @ApiProperty({ format: 'uuid' })
  etudiantId: string;

  @ApiProperty({ nullable: true, type: String, description: 'Matricule ISSEG' })
  matricule: string | null;

  @ApiProperty()
  nom: string;

  @ApiProperty()
  prenom: string;

  @ApiProperty({ enum: ReponsePresentationNotes })
  reponse: ReponsePresentationNotes;

  @ApiProperty({ nullable: true, type: String, description: 'Motif de la contestation' })
  motif: string | null;

  @ApiProperty({ nullable: true, type: Date })
  reponduLe: Date | null;

  @ApiProperty({ nullable: true, type: Date })
  traiteeLe: Date | null;

  @ApiProperty({ nullable: true, type: String, description: 'Réponse de l’enseignant à la contestation' })
  traitement: string | null;
}

export class EtatPresentationResponseDto {
  @ApiProperty({ type: LotNotesResponseDto, description: 'Lot, avec le résumé de sa dernière présentation' })
  lot: LotNotesResponseDto;

  @ApiProperty({ type: [ReponsePresentationResponseDto], description: 'Réponses, par nom puis prénom' })
  data: ReponsePresentationResponseDto[];

  @ApiProperty({ type: PaginationMetaDto })
  meta: PaginationMetaDto;
}

/** Présentation vue par l'étudiant : ses notes du lot et sa réponse. */
export class PresentationEtudiantResponseDto {
  @ApiProperty({ format: 'uuid', description: 'Identifiant à utiliser pour répondre' })
  reponseId: string;

  @ApiProperty({ format: 'uuid' })
  lotId: string;

  @ApiProperty()
  numero: number;

  @ApiProperty()
  coursCode: string;

  @ApiProperty()
  coursTitre: string;

  @ApiProperty()
  classeLibelle: string;

  @ApiProperty()
  anneeLibelle: string;

  @ApiProperty({ enum: SessionNotes })
  session: SessionNotes;

  @ApiProperty({ description: 'Date limite de réponse' })
  echeance: Date;

  @ApiProperty({ enum: ReponsePresentationNotes })
  reponse: ReponsePresentationNotes;

  @ApiProperty({ nullable: true, type: String })
  motif: string | null;

  @ApiProperty({ nullable: true, type: Date })
  reponduLe: Date | null;

  @ApiProperty({ nullable: true, type: Date })
  traiteeLe: Date | null;

  @ApiProperty({ nullable: true, type: String, description: 'Réponse de l’enseignant à sa contestation' })
  traitement: string | null;

  @ApiProperty({ type: [NotePublieeResponseDto], description: 'Ses notes du lot (non publiées)' })
  notes: NotePublieeResponseDto[];
}

export class PaginatedPresentationsEtudiantResponseDto {
  @ApiProperty({ type: [PresentationEtudiantResponseDto] })
  data: PresentationEtudiantResponseDto[];

  @ApiProperty({ type: PaginationMetaDto })
  meta: PaginationMetaDto;
}
