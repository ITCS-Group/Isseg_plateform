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

  @ApiProperty({
    type: Date,
    nullable: true,
    description: 'Première lecture par l’appelant ; nul s’il ne l’a pas lu ou n’en est pas destinataire',
  })
  luLe: Date | null;

  @ApiProperty({
    type: Number,
    nullable: true,
    description: 'Nombre de destinataires qui ont lu le message ; nul si l’appelant n’en est pas l’expéditeur',
  })
  nombreLectures: number | null;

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

export class LectureMessageDto {
  @ApiProperty({ format: 'uuid', description: 'Identifiant d’un des destinataires' })
  utilisateurId: string;

  @ApiProperty()
  luLe: Date;
}

export class MessageDetailResponseDto extends MessageResponseDto {
  @ApiProperty({ type: [PieceMessageDto] })
  pieces: PieceMessageDto[];

  @ApiProperty({ type: [LectureMessageDto], description: 'Vide si l’appelant n’est pas l’expéditeur' })
  lectures: LectureMessageDto[];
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
