import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ActionDemandeDocument,
  StatutDemandeDocument,
  StatutDocumentGenere,
  TypeDocumentOfficiel,
} from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  IsEnum,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { PaginationDto, PaginationMetaDto } from '../../../common/dto/pagination.dto';
import { MONTANT_MAX_GNF, normaliserReference } from '../../preuves-paiement/dto/preuves-paiement.dto';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const majuscules = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toUpperCase() : value;

/** Contenu d'une demande, commun au dépôt par l'étudiant et par la Scolarité. */
export class ContenuDemandeDocumentDto {
  @ApiProperty({ enum: TypeDocumentOfficiel })
  @Transform(majuscules)
  @IsEnum(TypeDocumentOfficiel)
  type: TypeDocumentOfficiel;

  @ApiProperty({ format: 'uuid', description: 'Année universitaire concernée (inscription de l’étudiant)' })
  @IsUUID('4')
  anneeId: string;

  @ApiPropertyOptional({ maxLength: 500, description: 'Usage déclaré (concours, dossier de bourse…)' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  motifDemande?: string;
}

/** Demande déposée par la Scolarité pour un étudiant. */
export class CreerDemandeDocumentDto extends ContenuDemandeDocumentDto {
  @ApiProperty({ example: 'ISSEG-2026-0042', description: 'Matricule ISSEG de l’étudiant' })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(50)
  matricule: string;
}

export class VersionDemandeDocumentDto {
  @ApiProperty({ minimum: 1, description: 'Version lue (verrou optimiste)' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  version: number;
}

export class ConformiteDemandeDocumentDto extends VersionDemandeDocumentDto {
  @ApiPropertyOptional({
    maxLength: 500,
    description:
      'Mention complémentaire imprimée sur le document (ex. date et intitulé de la soutenance), vérifiée par la Scolarité',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  complement?: string;
}

export class PaiementDemandeDocumentDto extends VersionDemandeDocumentDto {
  @ApiProperty({ example: 'Q-2026-000123', description: 'Référence du reçu (espaces retirés, majuscules)' })
  @Transform(({ value }) => normaliserReference(value))
  @IsString()
  @MinLength(3)
  @MaxLength(100)
  @Matches(/^[A-Z0-9][A-Z0-9\-_/.]*$/, {
    message: 'La référence ne contient que des lettres, chiffres et les signes - _ / .',
  })
  referenceRecu: string;

  @ApiProperty({ example: '2026-12-20', description: 'Date de paiement figurant sur le reçu (AAAA-MM-JJ)' })
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'La date de paiement doit être au format AAAA-MM-JJ' })
  @IsISO8601({ strict: true }, { message: 'Date de paiement invalide' })
  datePaiement: string;

  @ApiPropertyOptional({ description: 'Montant en francs guinéens, s’il figure sur le reçu' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(MONTANT_MAX_GNF)
  montant?: number;
}

export class DelivranceDto extends VersionDemandeDocumentDto {
  @ApiProperty({
    maxLength: 200,
    example: "L'étudiant en personne",
    description: 'Personne à qui le document est remis (l’étudiant, un mandataire…)',
  })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  remisA: string;
}

export class RejetDto extends VersionDemandeDocumentDto {
  @ApiProperty({ maxLength: 500, description: 'Motif du rejet, communiqué à l’étudiant' })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  motif: string;
}

export class AnnulationDto extends VersionDemandeDocumentDto {
  @ApiProperty({
    maxLength: 500,
    description: 'Motif de l’annulation, communiqué à l’étudiant ; jamais rendu public',
  })
  @Transform(trim)
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  motif: string;
}

/** Filtres de l'étudiant sur ses propres demandes. */
export class MesDemandesDocumentsQueryDto extends PaginationDto {
  @ApiPropertyOptional({ enum: StatutDemandeDocument })
  @IsOptional()
  @IsEnum(StatutDemandeDocument)
  statut?: StatutDemandeDocument;

  @ApiPropertyOptional({ enum: TypeDocumentOfficiel })
  @IsOptional()
  @IsEnum(TypeDocumentOfficiel)
  type?: TypeDocumentOfficiel;
}

export class ListDemandesDocumentsQueryDto extends MesDemandesDocumentsQueryDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  etudiantId?: string;

  @ApiPropertyOptional({ description: 'Recherche dans le matricule, le nom et le prénom' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  q?: string;
}

export class EtudiantResumeDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ nullable: true, type: String }) matricule: string | null;
  @ApiProperty() nom: string;
  @ApiProperty() prenom: string;
}

export class DocumentLieDto {
  @ApiProperty({ format: 'uuid', description: 'Document (lecture : GET /documents/:id)' }) id: string;
  @ApiProperty({ example: 'ATT-2026-00042' }) numero: string;
  @ApiProperty({ enum: StatutDocumentGenere }) statut: StatutDocumentGenere;
  @ApiProperty({ nullable: true, type: String, format: 'uuid', description: 'PDF archivé, une fois généré' })
  fichierId: string | null;
  @ApiProperty({ nullable: true, type: Date, description: 'Document révoqué : il ne fait plus foi' })
  revoqueLe: Date | null;
}

export class DemandeDocumentDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ type: EtudiantResumeDto }) etudiant: EtudiantResumeDto;
  @ApiProperty({ enum: TypeDocumentOfficiel }) type: TypeDocumentOfficiel;
  @ApiProperty() libelleType: string;
  @ApiProperty({ format: 'uuid' }) anneeId: string;
  @ApiProperty() anneeLibelle: string;
  @ApiProperty({ enum: StatutDemandeDocument }) statut: StatutDemandeDocument;
  @ApiProperty({ description: 'Paiement constaté exigé avant la génération' }) payante: boolean;
  @ApiProperty({ description: 'Déposée par l’étudiant lui-même' }) parEtudiant: boolean;
  @ApiProperty({ type: DocumentLieDto, nullable: true }) document: DocumentLieDto | null;
  @ApiProperty({ nullable: true, type: Date }) delivreLe: Date | null;
  @ApiProperty() version: number;
  @ApiProperty() createdAt: Date;
}

export class EntreeJournalDemandeDto {
  @ApiProperty({ enum: ActionDemandeDocument }) action: ActionDemandeDocument;
  @ApiProperty({ enum: StatutDemandeDocument, nullable: true }) statutAvant: StatutDemandeDocument | null;
  @ApiProperty({ enum: StatutDemandeDocument }) statutApres: StatutDemandeDocument;
  @ApiProperty({ nullable: true, type: String }) motif: string | null;
  @ApiProperty({ format: 'uuid' }) acteurId: string;
  @ApiProperty() createdAt: Date;
}

export class DemandeDocumentDetailDto extends DemandeDocumentDto {
  @ApiProperty({ nullable: true, type: String }) motifDemande: string | null;
  @ApiProperty({ format: 'uuid' }) deposeParId: string;
  @ApiProperty({ nullable: true, type: String }) complement: string | null;
  @ApiProperty({ nullable: true, type: Date }) conformeLe: Date | null;
  @ApiProperty({ nullable: true, type: String }) paiementReference: string | null;
  @ApiProperty({ nullable: true, type: String, example: '2026-12-20' }) paiementDate: string | null;
  @ApiProperty({ nullable: true, type: Number }) paiementMontant: number | null;
  @ApiProperty({ nullable: true, type: Date }) paiementConstateLe: Date | null;
  @ApiProperty({ nullable: true, type: Date }) genereLe: Date | null;
  @ApiProperty({ nullable: true, type: String }) remisA: string | null;
  @ApiProperty({ nullable: true, type: Date }) rejeteLe: Date | null;
  @ApiProperty({ nullable: true, type: String }) motifRejet: string | null;
  @ApiProperty({ nullable: true, type: Date }) annuleeLe: Date | null;
  @ApiProperty({ nullable: true, type: String }) motifAnnulation: string | null;
  @ApiProperty({ type: [EntreeJournalDemandeDto], description: 'Journal de traitement et de délivrance' })
  journal: EntreeJournalDemandeDto[];
}

export class PaginatedDemandesDocumentsResponseDto {
  @ApiProperty({ type: [DemandeDocumentDto] }) data: DemandeDocumentDto[];
  @ApiProperty({ type: PaginationMetaDto }) meta: PaginationMetaDto;
}
