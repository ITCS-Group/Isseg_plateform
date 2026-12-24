import { ApiProperty, ApiPropertyOptional, PickType } from '@nestjs/swagger';
import { RegistreCourrier, StatutCourrier } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { PaginationMetaDto } from '../../common/dto/pagination.dto';
import { EmettreDiffusionDto } from '../../notifications/diffusions/dto/diffusions.dto';
import { PieceCourrierDto } from '../dto/courrier.dto';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/** Cible de la diffusion d'un acte : mêmes règles que les diffusions ciblées (B-07). */
export class DiffuserActeDto extends PickType(EmettreDiffusionDto, [
  'typeCible',
  'cible',
  'publicCible',
] as const) {
  @ApiPropertyOptional({
    maxLength: 2000,
    description: 'Message d’accompagnement ; par défaut, l’objet de l’acte',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  message?: string;
}

/** Ce qu'un destinataire voit d'un acte : jamais les observations internes ni l'historique. */
export class ActeResumeDto {
  @ApiProperty() id: string;
  @ApiProperty({ enum: RegistreCourrier }) registre: RegistreCourrier;
  @ApiProperty({ example: 'ACT-2026-00012' }) numero: string;
  @ApiProperty() rubrique: string;
  @ApiProperty() objet: string;
  @ApiProperty({ nullable: true, type: String, example: '2026-12-20' }) dateCourrier: string | null;
  @ApiProperty({ enum: StatutCourrier, description: 'ANNULE si l’acte a été annulé après diffusion' })
  statut: StatutCourrier;
}

export class ReceptionActeDto {
  @ApiProperty() notificationId: string;
  @ApiProperty() diffusionId: string;
  @ApiProperty() recuLe: Date;
  @ApiProperty({ nullable: true, type: Date }) lueLe: Date | null;
  @ApiProperty({ nullable: true, type: Date }) accuseLe: Date | null;
}

export class ActeRecuDto extends ReceptionActeDto {
  @ApiProperty({ type: ActeResumeDto }) acte: ActeResumeDto;
}

export class PaginatedActesRecusResponseDto {
  @ApiProperty({ type: [ActeRecuDto] }) data: ActeRecuDto[];
  @ApiProperty({ type: PaginationMetaDto }) meta: PaginationMetaDto;
}

export class ActeRecuDetailDto {
  @ApiProperty({ type: ActeResumeDto }) acte: ActeResumeDto;
  @ApiProperty({ type: [PieceCourrierDto], description: 'Scans, lisibles par GET /fichiers/:id/contenu' })
  pieces: PieceCourrierDto[];
  @ApiProperty({ type: [ReceptionActeDto], description: 'Vos réceptions de cet acte (une par diffusion)' })
  receptions: ReceptionActeDto[];
}
