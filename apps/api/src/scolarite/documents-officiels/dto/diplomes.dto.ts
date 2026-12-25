import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ActionDiplome, StatutDiplome } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsEnum, IsOptional, IsString, IsUUID, MaxLength, MinLength } from 'class-validator';
import { PaginationDto, PaginationMetaDto } from '../../../common/dto/pagination.dto';
import { DocumentLieDto, EtudiantResumeDto } from './demandes-documents.dto';

export {
  AnnulationDto,
  DelivranceDto,
  RejetDto,
  VersionDemandeDocumentDto as VersionDto,
} from './demandes-documents.dto';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class ElaborerDiplomeDto {
  @ApiProperty({ example: 'ISSEG-2026-0042', description: 'Matricule ISSEG de l’étudiant' })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(50)
  matricule: string;

  @ApiProperty({ format: 'uuid', description: 'Année d’obtention (inscription de l’étudiant cette année)' })
  @IsUUID('4')
  anneeId: string;

  @ApiProperty({
    maxLength: 300,
    example: 'Licence professionnelle en Sciences de l’Éducation',
    description: 'Intitulé du diplôme, tel qu’il sera imprimé',
  })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(300)
  intitule: string;

  @ApiPropertyOptional({ maxLength: 100, example: 'Bien' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  mention?: string;
}

export class MesDiplomesQueryDto extends PaginationDto {
  @ApiPropertyOptional({ enum: StatutDiplome })
  @IsOptional()
  @IsEnum(StatutDiplome)
  statut?: StatutDiplome;
}

export class ListDiplomesQueryDto extends MesDiplomesQueryDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  departementId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  etudiantId?: string;
}

export class SignatureDiplomeDto {
  @ApiProperty() le: Date;
  @ApiProperty({ format: 'uuid' }) parId: string;
}

export class DiplomeDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ type: EtudiantResumeDto }) etudiant: EtudiantResumeDto;
  @ApiProperty({ format: 'uuid' }) anneeId: string;
  @ApiProperty() anneeLibelle: string;
  @ApiProperty({ format: 'uuid' }) departementId: string;
  @ApiProperty() intitule: string;
  @ApiProperty({ nullable: true, type: String }) mention: string | null;
  @ApiProperty({ enum: StatutDiplome }) statut: StatutDiplome;
  @ApiProperty({ type: SignatureDiplomeDto, nullable: true })
  signatureDepartement: SignatureDiplomeDto | null;
  @ApiProperty({ type: SignatureDiplomeDto, nullable: true }) signatureDirection: SignatureDiplomeDto | null;
  @ApiProperty({ type: DocumentLieDto, nullable: true }) document: DocumentLieDto | null;
  @ApiProperty() version: number;
  @ApiProperty() createdAt: Date;
}

export class EntreeJournalDiplomeDto {
  @ApiProperty({ enum: ActionDiplome }) action: ActionDiplome;
  @ApiProperty({ enum: StatutDiplome, nullable: true }) statutAvant: StatutDiplome | null;
  @ApiProperty({ enum: StatutDiplome }) statutApres: StatutDiplome;
  @ApiProperty({ nullable: true, type: String }) motif: string | null;
  @ApiProperty({ format: 'uuid' }) acteurId: string;
  @ApiProperty() createdAt: Date;
}

export class FiliereDiplomeDto {
  @ApiProperty() code: string;
  @ApiProperty() nom: string;
}

export class TitulaireDiplomeDto {
  @ApiProperty() nom: string;
  @ApiProperty() prenom: string;
  @ApiProperty({ example: '2002-03-04', description: 'Date seule' }) dateNaissance: string;
  @ApiProperty({ nullable: true, type: String }) matricule: string | null;
  @ApiProperty({ nullable: true, type: String }) ine: string | null;
}

/** Contenu du diplôme arrêté à l'élaboration : ce que chaque signataire signe. */
export class DonneesDiplomeDto {
  @ApiProperty() intitule: string;
  @ApiProperty({ nullable: true, type: String }) mention: string | null;
  @ApiProperty({ type: TitulaireDiplomeDto }) etudiant: TitulaireDiplomeDto;
  @ApiProperty() anneeUniversitaire: string;
  @ApiProperty({ type: FiliereDiplomeDto }) filiere: FiliereDiplomeDto;
  @ApiProperty({ description: 'Nom du département' }) departement: string;
}

export class DiplomeDetailDto extends DiplomeDto {
  @ApiProperty({
    type: DonneesDiplomeDto,
    description: 'Contenu figé à l’élaboration, imprimé tel quel : à relire avant de signer',
  })
  donnees: DonneesDiplomeDto;
  @ApiProperty({ description: 'SHA-256 des données arrêtées à l’élaboration, objet des signatures' })
  empreinte: string;
  @ApiProperty({ format: 'uuid' }) elaboreParId: string;
  @ApiProperty({ nullable: true, type: Date }) delivreLe: Date | null;
  @ApiProperty({ nullable: true, type: String }) remisA: string | null;
  @ApiProperty({ nullable: true, type: Date }) rejeteLe: Date | null;
  @ApiProperty({ nullable: true, type: String }) motifRejet: string | null;
  @ApiProperty({ nullable: true, type: Date }) annuleLe: Date | null;
  @ApiProperty({ nullable: true, type: String }) motifAnnulation: string | null;
  @ApiProperty({ type: [EntreeJournalDiplomeDto] }) journal: EntreeJournalDiplomeDto[];
}

export class PaginatedDiplomesResponseDto {
  @ApiProperty({ type: [DiplomeDto] }) data: DiplomeDto[];
  @ApiProperty({ type: PaginationMetaDto }) meta: PaginationMetaDto;
}
