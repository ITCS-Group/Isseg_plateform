import { ApiProperty } from '@nestjs/swagger';
import { StatutDossier, TypeDossierInscription } from '@prisma/client';

/** Dossier d'inscription tel que créé (état BROUILLON). */
export class DossierInscriptionCreatedResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  etudiantId: string;

  @ApiProperty({ format: 'uuid' })
  anneeId: string;

  @ApiProperty({ format: 'uuid' })
  classeId: string;

  @ApiProperty({ type: [String], example: ['Acte de naissance'] })
  documentsFournis: string[];

  @ApiProperty({ enum: TypeDossierInscription, example: TypeDossierInscription.INSCRIPTION })
  typeDossier: TypeDossierInscription;

  @ApiProperty({ enum: StatutDossier, example: StatutDossier.BROUILLON })
  statutDossier: StatutDossier;

  @ApiProperty({
    example: 1,
    description: 'Version du dossier, à renvoyer en `expectedVersion` lors de la soumission',
  })
  version: number;

  @ApiProperty()
  createdAt: Date;
}
