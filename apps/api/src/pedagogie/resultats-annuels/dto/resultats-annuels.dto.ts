import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsUUID } from 'class-validator';
import { PaginationDto, PaginationMetaDto } from '../../../common/dto/pagination.dto';

export class ResultatsClasseQueryDto extends PaginationDto {
  @ApiProperty({ format: 'uuid', description: 'Année universitaire' })
  @IsUUID('4')
  anneeId: string;
}

export class AnneeQueryDto {
  @ApiProperty({ format: 'uuid', description: 'Année universitaire' })
  @IsUUID('4')
  anneeId: string;
}

export class AnneeOptionnelleQueryDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Année universitaire ; par défaut, la plus récente de vos inscriptions',
  })
  @IsOptional()
  @IsUUID('4')
  anneeId?: string;
}

export class ResultatCoursResponseDto {
  @ApiProperty({ format: 'uuid' }) coursClasseId: string;
  @ApiProperty() codeCours: string;
  @ApiProperty() titre: string;
  @ApiProperty({ nullable: true, type: Number }) coefficient: number | null;
  @ApiProperty({ nullable: true, type: Number }) credits: number | null;
  @ApiProperty({
    enum: ['EN_ATTENTE', 'INCOMPLET', 'VALIDE', 'NON_VALIDE'],
    description: 'EN_ATTENTE : notes de session normale non publiées ; INCOMPLET : note manquante',
  })
  statut: string;
  @ApiProperty({ nullable: true, type: Number }) moyenneSessionNormale: number | null;
  @ApiProperty({ nullable: true, type: Number }) noteRattrapage: number | null;
  @ApiProperty() rattrapageApplique: boolean;
  @ApiProperty({ nullable: true, type: Number, description: 'Moyenne finale du cours' }) moyenne:
    number | null;
  @ApiProperty() creditsAcquis: number;
  @ApiProperty({ nullable: true, type: String }) raison: string | null;
}

export class DetteResponseDto {
  @ApiProperty({ format: 'uuid' }) coursClasseId: string;
  @ApiProperty() codeCours: string;
  @ApiProperty() titre: string;
}

export class ProgressionResponseDto {
  @ApiProperty({ description: 'Crédits validés sur les années calculées jusqu’à l’année consultée' })
  creditsCumules: number;
  @ApiProperty({ description: 'Crédits à acquérir pour le diplôme (configuration, 129 par défaut)' })
  creditsObjectifDiplome: number;
  @ApiProperty({ type: [String], description: 'Années non comptées (paramètres de calcul non saisis)' })
  anneesNonCalculees: string[];
}

export class ResultatAnnuelResumeDto {
  @ApiProperty({ format: 'uuid' }) etudiantId: string;
  @ApiProperty({ nullable: true, type: String }) matricule: string | null;
  @ApiProperty({ nullable: true, type: String }) ine: string | null;
  @ApiProperty() nom: string;
  @ApiProperty() prenom: string;
  @ApiProperty({ description: 'Tous les cours de l’année sont calculés' }) complet: boolean;
  @ApiProperty({ nullable: true, type: Number }) moyenneGenerale: number | null;
  @ApiProperty({ nullable: true, type: String }) mention: string | null;
  @ApiProperty() creditsValides: number;
  @ApiProperty() creditsInscrits: number;
  @ApiProperty() nombreDettes: number;
}

export class ResultatAnnuelResponseDto extends ResultatAnnuelResumeDto {
  @ApiProperty({ format: 'uuid' }) anneeId: string;
  @ApiProperty() anneeLibelle: string;
  @ApiProperty({ format: 'uuid' }) classeId: string;
  @ApiProperty() classeLibelle: string;
  @ApiProperty() filiereCode: string;
  @ApiProperty({ type: [ResultatCoursResponseDto] }) cours: ResultatCoursResponseDto[];
  @ApiProperty({ type: [DetteResponseDto] }) dettes: DetteResponseDto[];
  @ApiProperty({ type: ProgressionResponseDto }) progression: ProgressionResponseDto;
}

export class PaginatedResultatsClasseResponseDto {
  @ApiProperty({ type: [ResultatAnnuelResumeDto], description: 'Étudiants inscrits, par nom puis prénom' })
  data: ResultatAnnuelResumeDto[];
  @ApiProperty({ type: PaginationMetaDto }) meta: PaginationMetaDto;
}
