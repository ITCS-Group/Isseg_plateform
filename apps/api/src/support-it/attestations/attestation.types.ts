import { ApiProperty } from '@nestjs/swagger';
import { StatutDocumentGenere } from '@prisma/client';

/** Registre de numérotation, créé par l'`ADMIN` (aucun registre dans le seed). */
export const REGISTRE_ATTESTATION_IT = 'ATTESTATIONS_SUPPORT_IT';
/** Modèle PDF du worker (`apps/worker/src/documents-pdf/modeles.ts`). */
export const MODELE_ATTESTATION_IT = 'ATTESTATION_SUPPORT_IT_V1';
/** Objet métier du document : l'inscription réussie. */
export const ENTITE_ATTESTATION_IT = 'InscriptionCoursSupportIT';

/** Ce qu'il faut savoir d'une réussite pour l'attester. */
export interface ReussiteFormation {
  inscriptionId: string;
  participantNom: string;
  participantPrenom: string;
  coursTitre: string;
  coursNiveau: string;
  dateReussite: Date;
}

/** Attestation numérotée d'une inscription (dernière demandée). */
export class AttestationInscriptionDto {
  @ApiProperty({ format: 'uuid', description: 'Document (lecture : GET /documents/:id)' })
  documentId: string;
  @ApiProperty({ example: 'ATT-IT-2026-00001' }) numero: string;
  @ApiProperty({ enum: StatutDocumentGenere }) statut: StatutDocumentGenere;
  @ApiProperty() demandeLe: Date;
  @ApiProperty({
    nullable: true,
    type: String,
    format: 'uuid',
    description: 'PDF archivé, une fois généré (GET /fichiers/:id/contenu)',
  })
  fichierId: string | null;
  @ApiProperty({ nullable: true, type: Date, description: 'Attestation révoquée : elle ne fait plus foi' })
  revoqueLe: Date | null;
}

/**
 * Attestation renvoyée par l'évaluation. `numeroReference` est le numéro du
 * document ; `contenu` est un résumé en texte, gardé pour les écrans existants.
 */
export class AttestationSupportITData {
  @ApiProperty() participantNom: string;
  @ApiProperty() participantPrenom: string;
  @ApiProperty() coursTitre: string;
  @ApiProperty() dateReussite: Date;
  @ApiProperty({ example: 'ATT-IT-2026-00001' }) numeroReference: string;
  @ApiProperty() contenu: string;
  @ApiProperty({ format: 'uuid' }) documentId: string;
}
