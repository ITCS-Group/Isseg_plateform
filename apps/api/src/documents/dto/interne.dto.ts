import { ApiProperty } from '@nestjs/swagger';
import { StatutDocumentGenere } from '@prisma/client';
import { IsString, Matches, MaxLength, MinLength } from 'class-validator';

/** Ce que le worker lit pour produire le PDF (route interne). */
export class ContenuDocumentDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ example: 'RN-2026-00042' }) numero: string;
  @ApiProperty({ example: 'DEMONSTRATION_V1' }) modele: string;
  @ApiProperty({ enum: StatutDocumentGenere }) statut: StatutDocumentGenere;
  @ApiProperty() jetonVerification: string;
  @ApiProperty() demandeLe: Date;
  @ApiProperty({
    nullable: true,
    type: Object,
    description: 'Données du modèle ; null si le document n’est plus à générer (statut ≠ DEMANDE)',
  })
  donnees: Record<string, unknown> | null;
}

export class DepotDocumentDto {
  @ApiProperty({ description: 'SHA-256 du PDF calculé par le worker (hexadécimal minuscule)' })
  @IsString()
  @Matches(/^[0-9a-f]{64}$/, { message: 'sha256 : 64 caractères hexadécimaux minuscules' })
  sha256: string;
}

export class EchecDocumentDto {
  @ApiProperty({ example: 'Modèle inconnu : RELEVE_V9', description: 'Motif court, sans donnée personnelle' })
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  motif: string;
}
