import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { CategorieNotification } from '@prisma/client';
import { PaginationMetaDto } from '../../common/dto/pagination.dto';

/**
 * Notification telle que vue par son destinataire.
 *
 * Volontairement sans `destinataireId` (c'est toujours l'appelant) ni
 * relation : la liste est consultée souvent, sur des connexions lentes.
 */
export class NotificationResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ enum: CategorieNotification })
  categorie: CategorieNotification;

  @ApiProperty()
  titre: string;

  @ApiProperty()
  message: string;

  @ApiPropertyOptional({ nullable: true, example: '/pedagogie/notes/123' })
  lien: string | null;

  @ApiPropertyOptional({ nullable: true, example: 'NoteEtudiant' })
  entity: string | null;

  @ApiPropertyOptional({ nullable: true })
  entityId: string | null;

  @ApiProperty()
  requiertAccuse: boolean;

  @ApiPropertyOptional({ nullable: true })
  lueLe: Date | null;

  @ApiPropertyOptional({ nullable: true })
  accuseLe: Date | null;

  @ApiProperty()
  createdAt: Date;
}

export class PaginatedNotificationResponseDto {
  @ApiProperty({ type: [NotificationResponseDto] })
  data: NotificationResponseDto[];

  @ApiProperty({ type: PaginationMetaDto })
  meta: PaginationMetaDto;
}

export class NotificationCountResponseDto {
  @ApiProperty({ example: 3 })
  count: number;
}
