import { ApiProperty } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';
import { PaginationDto } from '../../../common/dto/pagination.dto';

export class ListFeuilleNotesQueryDto extends PaginationDto {
  @ApiProperty({ format: 'uuid', description: 'UUID de l’année universitaire des inscriptions' })
  @IsUUID('4')
  anneeId: string;
}
