import { ApiProperty } from '@nestjs/swagger';
import { OutboxEventStatus } from '@prisma/client';
import { PaginationMetaDto } from '../../common/dto/pagination.dto';

/**
 * Événement d'outbox tel qu'exposé à l'administration : sans le `payload`,
 * qui peut contenir des données personnelles (adresse e-mail, contenu d'un
 * message) inutiles au suivi du relais.
 */
export class OutboxEventResponseDto {
  @ApiProperty({ example: '550e8400-e29b-41d4-a716-446655440000' })
  id: string;

  @ApiProperty({ example: '7c9e6679-7425-40de-944b-e07fc1f90ae7' })
  aggregateId: string;

  @ApiProperty({ example: 'EmailNotificationRequested' })
  eventType: string;

  @ApiProperty({ enum: OutboxEventStatus, example: OutboxEventStatus.FAILED })
  status: OutboxEventStatus;

  @ApiProperty({ example: 3, description: 'Tentatives de publication en échec' })
  attempts: number;

  @ApiProperty({
    example: 'Error: Délai de publication dépassé (10000 ms)',
    nullable: true,
    type: String,
    description: 'Dernière erreur, tronquée et sans secret',
  })
  lastError: string | null;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty({ description: 'Date à partir de laquelle le relais peut le reprendre' })
  availableAt: Date;

  @ApiProperty({ nullable: true, type: Date })
  processedAt: Date | null;
}

export class PaginatedOutboxEventResponseDto {
  @ApiProperty({ type: [OutboxEventResponseDto] })
  data: OutboxEventResponseDto[];

  @ApiProperty({ type: PaginationMetaDto })
  meta: PaginationMetaDto;
}
