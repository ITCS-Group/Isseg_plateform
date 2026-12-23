import { ApiPropertyOptional, ApiProperty } from '@nestjs/swagger';

/**
 * Réponse complète — réservée à la Scolarité et à l'administration
 * (`ROLES_REPONSE_COMPLETE` dans `regularity.service.ts`). Le motif et la
 * date de paiement sont des données du dossier étudiant.
 */
export class RegularityStatusResponseDto {
  @ApiProperty({ description: 'Étudiant régulier (preuve de paiement Parcoursup, aucun abandon) ou non' })
  isRegular: boolean;

  @ApiPropertyOptional({ description: 'Motif si non régulier', nullable: true })
  reason?: string;

  @ApiPropertyOptional({ description: 'Date de paiement figurant sur le reçu Parcoursup constaté', nullable: true })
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
