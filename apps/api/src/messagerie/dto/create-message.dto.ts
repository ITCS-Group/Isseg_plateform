import { ApiProperty } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';
import { CONTENU_PLAFOND, DESTINATAIRES_PLAFOND } from '../messagerie.config';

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
}
