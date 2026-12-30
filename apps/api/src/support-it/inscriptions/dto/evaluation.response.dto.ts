import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { AttestationSupportITData } from '../../attestations/attestation.types';

export class EvaluationSupportITResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  inscriptionId: string;

  @ApiProperty()
  note: number;

  @ApiProperty()
  date: Date;

  @ApiProperty()
  statutReussite: boolean;

  @ApiPropertyOptional({
    type: AttestationSupportITData,
    description:
      'Attestation numérotée demandée à la réussite. Absente en cas d’échec, ou si le registre ' +
      '`ATTESTATIONS_SUPPORT_IT` n’est pas créé : elle se demande alors plus tard ' +
      '(POST /inscriptions-support-it/:id/attestation)',
  })
  attestation?: AttestationSupportITData;
}
