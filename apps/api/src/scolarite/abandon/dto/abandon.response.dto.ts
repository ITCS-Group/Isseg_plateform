import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { StatutAbandon } from '@prisma/client';

/** Représentation HTTP d'un Abandon — miroir 1:1 du modèle Prisma. */
export class AbandonResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  etudiantId: string;

  @ApiProperty({ format: 'uuid' })
  anneeId: string;

  @ApiProperty({ enum: StatutAbandon })
  statut: StatutAbandon;

  @ApiProperty()
  dateConstat: Date;

  @ApiProperty({ format: 'uuid' })
  signaleParId: string;

  @ApiPropertyOptional({ nullable: true })
  dateDemandeReprise: Date | null;

  @ApiPropertyOptional({ nullable: true })
  dateDecisionReprise: Date | null;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  decideParId: string | null;

  /**
   * Dernière instance du circuit `REPRISE_COURS` lancée pour cet abandon
   * (détail par `GET /circuits/instances/:id`). Renseignée sur la fiche et
   * après une demande de reprise, absente des listes.
   */
  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  instanceCircuitId?: string | null;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty()
  updatedAt: Date;
}

export class EtudiantAbandonDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ nullable: true, type: String }) matricule: string | null;
  @ApiProperty() nom: string;
  @ApiProperty() prenom: string;
}

export class AnneeAbandonDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ example: '2026-2027' }) libelle: string;
}

export class ClasseAbandonDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() libelle: string;
  @ApiProperty({ example: 'L3' }) niveau: string;
}

export class CircuitAbandonDto {
  @ApiProperty({ format: 'uuid' }) instanceId: string;
  @ApiProperty({ nullable: true, type: String, description: 'Libellé de l’étape en cours ; nul une fois clos' })
  etapeEnCours: string | null;
  @ApiProperty({ nullable: true, type: Date }) echeance: Date | null;
}

/** Ligne de liste : l'abandon, l'étudiant et l'année en clair. */
export class AbandonLigneDto extends AbandonResponseDto {
  @ApiProperty({ type: EtudiantAbandonDto }) etudiant: EtudiantAbandonDto;
  @ApiProperty({ type: AnneeAbandonDto }) annee: AnneeAbandonDto;
  @ApiProperty({ description: 'Le compte peut demander la reprise dans l’état actuel de l’abandon' })
  repriseDemandable: boolean;
}

export class AbandonDetailDto extends AbandonLigneDto {
  @ApiProperty({ type: ClasseAbandonDto, nullable: true, description: 'Classe de l’inscription de l’année' })
  classe: ClasseAbandonDto | null;
  @ApiProperty({ type: CircuitAbandonDto, nullable: true, description: 'Dernière demande de reprise' })
  circuit: CircuitAbandonDto | null;
}
