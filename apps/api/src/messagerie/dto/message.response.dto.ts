import { ApiProperty } from '@nestjs/swagger';
import { PaginationMetaDto } from '../../common/dto/pagination.dto';

class DestinataireDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty()
  nom: string;

  @ApiProperty()
  prenom: string;
}

export class MessageResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  expediteurId: string;

  @ApiProperty()
  expediteurNom: string;

  @ApiProperty()
  expediteurPrenom: string;

  @ApiProperty({ type: [DestinataireDto] })
  destinataires: DestinataireDto[];

  @ApiProperty()
  contenu: string;

  @ApiProperty({ description: 'Nombre de pièces jointes ; leur liste est dans le détail du message' })
  nombrePieces: number;

  @ApiProperty({ type: String, format: 'uuid', nullable: true, description: 'Message auquel celui-ci répond' })
  reponseAId: string | null;

  @ApiProperty()
  date: Date;

  @ApiProperty()
  createdAt: Date;
}

export class PieceMessageDto {
  @ApiProperty({ format: 'uuid', description: 'À lire par GET /fichiers/:id/contenu' })
  fichierId: string;

  @ApiProperty({ example: 'note-de-service.pdf' })
  nomOriginal: string;

  @ApiProperty({ example: 'application/pdf' })
  typeMime: string;

  @ApiProperty({ description: 'Taille en octets' })
  taille: number;
}

export class MessageDetailResponseDto extends MessageResponseDto {
  @ApiProperty({ type: [PieceMessageDto] })
  pieces: PieceMessageDto[];
}

export class PaginatedFilResponseDto {
  @ApiProperty({ type: [MessageDetailResponseDto] })
  data: MessageDetailResponseDto[];

  @ApiProperty({ type: PaginationMetaDto })
  meta: PaginationMetaDto;
}

export class PaginatedMessageResponseDto {
  @ApiProperty({ type: [MessageResponseDto] })
  data: MessageResponseDto[];

  @ApiProperty({ type: PaginationMetaDto })
  meta: PaginationMetaDto;
}
