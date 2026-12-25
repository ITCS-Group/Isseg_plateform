import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { StatutDocumentGenere } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsEnum, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { PaginationDto, PaginationMetaDto } from '../../common/dto/pagination.dto';
import { FORME_CODE_REGISTRE } from './registre.dto';

export class ListDocumentsQueryDto extends PaginationDto {
  @ApiPropertyOptional({ enum: StatutDocumentGenere })
  @IsOptional()
  @IsEnum(StatutDocumentGenere)
  statut?: StatutDocumentGenere;

  @ApiPropertyOptional({ example: 'RELEVE_NOTES', description: 'Code du registre' })
  @IsOptional()
  @IsString()
  @Matches(FORME_CODE_REGISTRE)
  registre?: string;

  @ApiPropertyOptional({ example: 'DEMONSTRATION_V1' })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  modele?: string;

  @ApiPropertyOptional({ example: 'Inscription', description: 'Objet métier (avec entityId)' })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  entity?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(60)
  entityId?: string;

  @ApiPropertyOptional({ example: 'RN-2026-00042', description: 'Numéro exact' })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  numero?: string;
}

/** Métadonnées d'un document : jamais ses données (`donnees`). */
export class DocumentResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ example: 'RN-2026-00042' }) numero: string;
  @ApiProperty({ example: 'RELEVE_NOTES' }) registre: string;
  @ApiProperty({ example: 'DEMONSTRATION_V1' }) modele: string;
  @ApiProperty({ nullable: true, type: String }) entity: string | null;
  @ApiProperty({ nullable: true, type: String }) entityId: string | null;
  @ApiProperty({ enum: StatutDocumentGenere }) statut: StatutDocumentGenere;
  @ApiProperty({ nullable: true, type: String, description: 'SHA-256 du PDF archivé' })
  sha256: string | null;
  @ApiProperty({
    nullable: true,
    type: String,
    description: 'Fichier archivé, téléchargeable par GET /fichiers/:id/contenu',
  })
  fichierId: string | null;
  @ApiProperty({ format: 'uuid' }) demandeurId: string;
  @ApiProperty({ nullable: true, type: String }) motifEchec: string | null;
  @ApiProperty() demandeLe: Date;
  @ApiProperty({ nullable: true, type: Date }) genereLe: Date | null;
  @ApiProperty({ nullable: true, type: Date, description: 'Révocation : le document n’est plus valide' })
  revoqueLe: Date | null;
  @ApiProperty({ nullable: true, type: String }) motifRevocation: string | null;
}

export class DocumentDetailResponseDto extends DocumentResponseDto {
  @ApiProperty({
    description: 'Jeton de vérification publique (imprimé sur le document sous forme de QR code)',
  })
  jetonVerification: string;
}

export class PaginatedDocumentResponseDto {
  @ApiProperty({ type: [DocumentResponseDto] })
  data: DocumentResponseDto[];

  @ApiProperty({ type: PaginationMetaDto })
  meta: PaginationMetaDto;
}

/** Réponse de la vérification publique : aucune donnée personnelle. */
export class VerificationDocumentResponseDto {
  @ApiProperty({ example: 'RN-2026-00042' }) numero: string;
  @ApiProperty({ example: 'Relevés de notes', description: 'Type de pièce (libellé du registre)' })
  type: string;
  @ApiProperty({ description: 'Date de génération (à défaut, de la demande)' }) date: Date;
  @ApiProperty({ nullable: true, type: String, description: 'SHA-256 du PDF authentique' })
  sha256: string | null;
  @ApiProperty({
    description: 'Vrai si le document a été généré et archivé par la plateforme, et n’est pas révoqué',
  })
  valide: boolean;
  @ApiProperty({
    nullable: true,
    type: Date,
    description: 'Date de révocation : document authentique mais qui ne fait plus foi',
  })
  revoqueLe: Date | null;
}

/** Révocation définitive d'un document (ADMIN). */
export class RevoquerDocumentDto {
  @ApiProperty({ example: 'Document établi par erreur', minLength: 3, maxLength: 500 })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  motif: string;
}

/** Document de démonstration (ADMIN) : exerce la chaîne sans module métier. */
export class DemandeDemonstrationDto {
  @ApiProperty({ example: 'DEMONSTRATION', description: 'Code du registre à utiliser' })
  @IsString()
  @Matches(FORME_CODE_REGISTRE)
  registre: string;

  @ApiProperty({ example: 'Document de démonstration' })
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  titre: string;

  @ApiProperty({ example: 'Ce document vérifie la chaîne de génération.' })
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  texte: string;
}
