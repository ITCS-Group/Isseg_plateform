import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { DecisionEtapeCircuit, IssueCircuit, StatutInstanceCircuit } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { booleenDeRequete } from '../../common/dto/booleen-de-requete';
import { PaginationDto, PaginationMetaDto } from '../../common/dto/pagination.dto';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const FORME_CODE = /^[A-Z][A-Z0-9_]*$/;

export class DeciderEtapeDto {
  @ApiProperty({ minimum: 1, description: 'Version lue (verrou optimiste)' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  version: number;

  @ApiProperty({
    enum: DecisionEtapeCircuit,
    description: 'AVIS : FAVORABLE ou DEFAVORABLE ; DECISION : ACCORDE ou REFUSE ; TRAITEMENT : FAIT',
  })
  @IsEnum(DecisionEtapeCircuit)
  decision: DecisionEtapeCircuit;

  @ApiPropertyOptional({ maxLength: 1000, description: 'Obligatoire pour DEFAVORABLE et REFUSE' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  commentaire?: string;
}

export class AnnulerInstanceCircuitDto {
  @ApiProperty({ minimum: 1, description: 'Version lue (verrou optimiste)' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  version: number;

  @ApiProperty({ maxLength: 500 })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  motif: string;
}

export class ListInstancesCircuitQueryDto extends PaginationDto {
  @ApiPropertyOptional({ example: 'REPRISE_COURS' })
  @IsOptional()
  @Matches(FORME_CODE)
  @MaxLength(50)
  circuit?: string;

  @ApiPropertyOptional({ enum: StatutInstanceCircuit })
  @IsOptional()
  @IsEnum(StatutInstanceCircuit)
  statut?: StatutInstanceCircuit;

  @ApiPropertyOptional({ description: 'Seulement les instances dont l’étape courante est en retard' })
  @IsOptional()
  @Transform(booleenDeRequete)
  @IsBoolean()
  enRetard?: boolean;
}

export class ListATraiterQueryDto extends PaginationDto {
  @ApiPropertyOptional({ example: 'REPRISE_COURS' })
  @IsOptional()
  @Matches(FORME_CODE)
  @MaxLength(50)
  circuit?: string;
}

export class EtapeCircuitDto {
  @ApiProperty() code: string;
  @ApiProperty() libelle: string;
  @ApiProperty({ enum: ['AVIS', 'DECISION', 'TRAITEMENT'] }) nature: string;
  @ApiProperty({ type: [String] }) roles: string[];
  @ApiProperty() delaiJours: number;
}

export class DefinitionCircuitDto {
  @ApiProperty() code: string;
  @ApiProperty() libelle: string;
  @ApiProperty({ type: [EtapeCircuitDto] }) etapes: EtapeCircuitDto[];
}

export class DecisionCircuitDto {
  @ApiProperty() id: string;
  @ApiProperty() etapeIndex: number;
  @ApiProperty() etapeCode: string;
  @ApiProperty({ enum: DecisionEtapeCircuit }) decision: DecisionEtapeCircuit;
  @ApiProperty({ nullable: true, type: String }) commentaire: string | null;
  @ApiProperty() auteurId: string;
  @ApiProperty() roleExerce: string;
  @ApiProperty() createdAt: Date;
}

export class InstanceCircuitDto {
  @ApiProperty() id: string;
  @ApiProperty() circuit: string;
  @ApiProperty() objet: string;
  @ApiProperty() entity: string;
  @ApiProperty() entityId: string;
  @ApiProperty({ nullable: true, type: String }) departementId: string | null;
  @ApiProperty({ nullable: true, type: String }) sectionId: string | null;
  @ApiProperty() initiateurId: string;
  @ApiProperty({ enum: StatutInstanceCircuit }) statut: StatutInstanceCircuit;
  @ApiProperty({ enum: IssueCircuit, nullable: true }) issue: IssueCircuit | null;
  @ApiProperty({ type: EtapeCircuitDto, nullable: true, description: 'Étape courante ; nulle une fois clos' })
  etapeCourante: EtapeCircuitDto | null;
  @ApiProperty() etapeIndex: number;
  @ApiProperty() etapeDebutLe: Date;
  @ApiProperty({ nullable: true, type: Date }) echeance: Date | null;
  @ApiProperty({ description: 'Échéance de l’étape courante dépassée' }) enRetard: boolean;
  @ApiProperty() relances: number;
  @ApiProperty({ nullable: true, type: String }) motifAnnulation: string | null;
  @ApiProperty({ nullable: true, type: Date }) closLe: Date | null;
  @ApiProperty() version: number;
  @ApiProperty() createdAt: Date;
}

export class InstanceCircuitDetailDto extends InstanceCircuitDto {
  @ApiProperty({ type: [EtapeCircuitDto], description: 'Étapes figées au lancement' })
  etapes: EtapeCircuitDto[];
  @ApiProperty({ type: [DecisionCircuitDto] }) decisions: DecisionCircuitDto[];
}

export class PaginatedInstancesCircuitResponseDto {
  @ApiProperty({ type: [InstanceCircuitDto] }) data: InstanceCircuitDto[];
  @ApiProperty({ type: PaginationMetaDto }) meta: PaginationMetaDto;
}

export class RelancesCircuitResponseDto {
  @ApiProperty({ description: 'Instances relancées' }) relancees: number;
  @ApiProperty({ description: 'Notifications envoyées' }) notifications: number;
}
