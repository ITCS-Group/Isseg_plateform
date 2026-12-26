import { ApiProperty } from '@nestjs/swagger';
import { PaginationMetaDto } from '../../../common/dto/pagination.dto';
import { AbandonLigneDto } from './abandon.response.dto';

export class AbandonListResponseDto {
  @ApiProperty({ type: [AbandonLigneDto] })
  data: AbandonLigneDto[];

  @ApiProperty({ type: PaginationMetaDto })
  meta: PaginationMetaDto;
}
