import { ApiProperty } from '@nestjs/swagger';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsUUID } from 'class-validator';

export class MarquerLusDto {
  @ApiProperty({ type: [String], format: 'uuid', description: 'Messages affichés à l’écran, 100 au plus' })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @IsUUID('4', { each: true })
  messageIds: string[];
}

export class CompteMessagesDto {
  @ApiProperty() count: number;
}
