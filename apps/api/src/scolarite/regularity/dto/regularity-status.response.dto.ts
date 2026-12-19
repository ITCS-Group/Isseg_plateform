import { ApiPropertyOptional, ApiProperty } from '@nestjs/swagger';

/**
 * Réponse complète — réservée à la Scolarité et à l'administration
 * (`ROLES_REPONSE_COMPLETE` dans `regularity.service.ts`). Le motif peut
 * contenir le montant restant dû : donnée financière du dossier étudiant.
 */
export class RegularityStatusResponseDto {
  @ApiProperty({ description: 'Étudiant régulier (frais de scolarité soldés) ou non' })
  isRegular: boolean;

  @ApiPropertyOptional({ description: 'Motif si non régulier', nullable: true })
  reason?: string;

  @ApiPropertyOptional({ description: 'Date de la dernière transaction complétée', nullable: true })
  lastPaymentDate?: Date;
}

/**
 * Réponse minimale — tout autre rôle autorisé (ex. BIBLIOTHECAIRE) :
 * « en règle » / « non en règle », sans motif ni détail du dossier
 * (spécification Scolarité & Bibliothèque, § 5).
 */
export class RegularityStatusMinimalResponseDto {
  @ApiProperty({ description: 'Étudiant en règle ou non — aucun motif ni détail communiqué' })
  isRegular: boolean;
}
