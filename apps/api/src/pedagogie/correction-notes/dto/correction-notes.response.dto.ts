import { ApiProperty } from '@nestjs/swagger';
import { SessionNotes, StatutCorrectionNotes, TypeEpreuve } from '@prisma/client';
import { PaginationMetaDto } from '../../../common/dto/pagination.dto';

export class LigneCorrectionResponseDto {
  @ApiProperty({ format: 'uuid' })
  noteEtudiantId: string;

  @ApiProperty({ format: 'uuid' })
  etudiantId: string;

  @ApiProperty({ nullable: true, type: String, description: 'Matricule ISSEG' })
  matricule: string | null;

  @ApiProperty()
  nom: string;

  @ApiProperty()
  prenom: string;

  @ApiProperty({ enum: TypeEpreuve })
  epreuveType: TypeEpreuve;

  @ApiProperty({ description: 'Valeur de la note au moment de la demande' })
  ancienneValeur: number;

  @ApiProperty({ description: 'Valeur rectifiée proposée' })
  nouvelleValeur: number;
}

export class CorrectionNotesResponseDto {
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
  demandeurId: string;

  @ApiProperty()
  demandeurNom: string;

  @ApiProperty()
  demandeurPrenom: string;

  @ApiProperty()
  motif: string;

  @ApiProperty({
    nullable: true,
    type: String,
    format: 'uuid',
    description: 'Réclamation fondée (N-05) soldée par cette demande si elle est approuvée',
  })
  reclamationId: string | null;

  @ApiProperty({ enum: StatutCorrectionNotes })
  statut: StatutCorrectionNotes;

  @ApiProperty({ description: 'Version de la demande (verrou optimiste de la décision)' })
  version: number;

  @ApiProperty({ nullable: true, type: String, format: 'uuid' })
  decideurId: string | null;

  @ApiProperty({ nullable: true, type: String })
  decideurNom: string | null;

  @ApiProperty({ nullable: true, type: String })
  decideurPrenom: string | null;

  @ApiProperty({
    nullable: true,
    type: String,
    description: 'Motif de la décision (obligatoire pour un refus)',
  })
  motifDecision: string | null;

  @ApiProperty({ nullable: true, type: Date })
  decideLe: Date | null;

  @ApiProperty({
    nullable: true,
    type: Number,
    description: 'Numéro de la version rectificative du lot créée par l’approbation',
  })
  numeroRectificatif: number | null;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty({ type: [LigneCorrectionResponseDto] })
  lignes: LigneCorrectionResponseDto[];
}

export class PaginatedCorrectionsNotesResponseDto {
  @ApiProperty({ type: [CorrectionNotesResponseDto] })
  data: CorrectionNotesResponseDto[];

  @ApiProperty({ type: PaginationMetaDto })
  meta: PaginationMetaDto;
}
