import { ApiPropertyOptional } from '@nestjs/swagger';
import { OutboxEventStatus } from '@prisma/client';
import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';
import { PaginationDto } from '../../common/dto/pagination.dto';

export class ListOutboxQueryDto extends PaginationDto {
  @ApiPropertyOptional({ enum: OutboxEventStatus, description: 'Filtrer par statut' })
  @IsOptional()
  @IsEnum(OutboxEventStatus)
  statut?: OutboxEventStatus;

  @ApiPropertyOptional({
    example: 'EmailNotificationRequested',
    description: "Filtrer par type d'événement (correspondance exacte)",
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  type?: string;
}
