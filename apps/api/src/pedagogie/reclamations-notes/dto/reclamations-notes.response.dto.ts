import { ApiProperty } from '@nestjs/swagger';
import { SessionNotes, StatutReclamationNotes, TypeEpreuve } from '@prisma/client';
import { PaginationMetaDto } from '../../../common/dto/pagination.dto';

export class NoteViseeResponseDto {
  @ApiProperty({ format: 'uuid' })
  noteId: string;

  @ApiProperty({ enum: TypeEpreuve })
  epreuveType: TypeEpreuve;

  @ApiProperty({ description: 'Note brute publiée, sur 20', example: 9.5 })
  note: number;
}

export class ReclamationNotesResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  lotId: string;

  @ApiProperty({ example: 'SEDU-L3-S1-101' })
  coursCode: string;

  @ApiProperty()
  coursTitre: string;

  @ApiProperty()
  classeLibelle: string;

  @ApiProperty({ example: '2026-2027' })
  anneeLibelle: string;

  @ApiProperty({ enum: SessionNotes })
  session: SessionNotes;

  @ApiProperty({ format: 'uuid' })
  etudiantId: string;

  @ApiProperty({ nullable: true, type: String, description: 'Matricule ISSEG' })
  matricule: string | null;

  @ApiProperty()
  etudiantNom: string;

  @ApiProperty()
  etudiantPrenom: string;

  @ApiProperty({ type: NoteViseeResponseDto, nullable: true, description: 'Nulle : réclamation sur le lot entier' })
  noteVisee: NoteViseeResponseDto | null;

  @ApiProperty()
  motif: string;

  @ApiProperty({ enum: StatutReclamationNotes })
  statut: StatutReclamationNotes;

  @ApiProperty()
  deposeeLe: Date;

  @ApiProperty({ nullable: true, type: Date })
  decideeLe: Date | null;

  @ApiProperty({ nullable: true, type: String, description: 'Motif de la décision de la section' })
  motifDecision: string | null;

  @ApiProperty({ description: 'Version (verrou optimiste de la décision)' })
  version: number;
}

export class EvenementReclamationNotesResponseDto {
  @ApiProperty({ enum: StatutReclamationNotes, description: 'Statut après la transition' })
  statut: StatutReclamationNotes;

  @ApiProperty({ format: 'uuid' })
  acteurId: string;

  @ApiProperty({ nullable: true, type: String })
  commentaire: string | null;

  @ApiProperty()
  createdAt: Date;
}

export class ReclamationNotesDetailResponseDto extends ReclamationNotesResponseDto {
  @ApiProperty({ type: [EvenementReclamationNotesResponseDto], description: 'Historique, du plus ancien au plus récent' })
  evenements: EvenementReclamationNotesResponseDto[];
}

export class PaginatedReclamationsNotesResponseDto {
  @ApiProperty({ type: [ReclamationNotesResponseDto] })
  data: ReclamationNotesResponseDto[];

  @ApiProperty({ type: PaginationMetaDto })
  meta: PaginationMetaDto;
}

export class CompteursReclamationsResponseDto {
  @ApiProperty({ description: 'Réclamations à instruire' })
  deposees: number;

  @ApiProperty({ description: 'Réclamations fondées, en attente de correction formelle (N-06)' })
  fondees: number;

  @ApiProperty()
  nonFondees: number;

  @ApiProperty({ description: 'Réclamations fondées soldées par une correction formelle approuvée (N-06)' })
  corrigees: number;
}

export class EtatReclamationsLotResponseDto {
  @ApiProperty({ format: 'uuid' })
  lotId: string;

  @ApiProperty({ description: 'Date de publication du lot, début de la période de réclamation' })
  publieLe: Date;

  @ApiProperty({ description: 'Fin de la période de réclamation (publication + durée configurée)' })
  echeance: Date;

  @ApiProperty({ description: 'Durée configurée de la période, en jours calendaires' })
  dureeJours: number;

  @ApiProperty({ description: 'Une réclamation peut encore être déposée' })
  periodeOuverte: boolean;

  @ApiProperty({
    description:
      'Résultats du lot clôturés : période terminée, aucune réclamation à instruire ni fondée en attente ' +
      'de correction',
  })
  cloture: boolean;

  @ApiProperty({
    type: CompteursReclamationsResponseDto,
    nullable: true,
    description: 'Compteurs par statut ; nuls pour un étudiant',
  })
  reclamations: CompteursReclamationsResponseDto | null;
}
