import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

/**
 * Métadonnées d'un fichier stocké. La clé de stockage interne n'est jamais
 * renvoyée : le contenu s'obtient par `GET /fichiers/:id/contenu`.
 */
export class FichierResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ example: 'releve-notes-L1.pdf' })
  nomOriginal: string;

  @ApiProperty({ example: 'application/pdf' })
  typeMime: string;

  @ApiProperty({ description: 'Taille en octets', example: 482113 })
  taille: number;

  @ApiProperty({ description: 'Empreinte SHA-256 (hexadécimal)', minLength: 64, maxLength: 64 })
  sha256: string;

  @ApiPropertyOptional({ nullable: true, example: 'DossierInscription' })
  entity: string | null;

  @ApiPropertyOptional({ nullable: true })
  entityId: string | null;

  @ApiProperty({ format: 'uuid' })
  deposeParId: string;

  @ApiProperty()
  createdAt: Date;
}
