import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';
import { CONTENU_PLAFOND, DESTINATAIRES_PLAFOND, PIECES_PLAFOND } from '../messagerie.config';

export class CreateMessageDto {
  // Plafonds absolus ; les limites configurées, plus basses, sont contrôlées
  // par MessageService.
  @ApiProperty({
    type: [String],
    format: 'uuid',
    description: 'Comptes actifs. 50 au plus par défaut (MESSAGERIE_DESTINATAIRES_MAX).',
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(DESTINATAIRES_PLAFOND)
  @IsUUID('4', { each: true })
  destinataireIds: string[];

  @ApiProperty({ description: '5 000 caractères au plus par défaut (MESSAGERIE_CONTENU_MAX).' })
  @IsString()
  @MinLength(1)
  @MaxLength(CONTENU_PLAFOND)
  contenu: string;

  @ApiPropertyOptional({
    type: [String],
    format: 'uuid',
    description:
      'Fichiers déposés auparavant par l’expéditeur (`POST /fichiers`, sans entity ni entityId). ' +
      '5 au plus par défaut (MESSAGERIE_PIECES_MAX).',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(PIECES_PLAFOND)
  @IsUUID('4', { each: true })
  fichierIds?: string[];

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Message auquel celui-ci répond, reçu ou envoyé par l’expéditeur : les deux forment un fil.',
  })
  @IsOptional()
  @IsUUID('4')
  reponseAId?: string;
}
