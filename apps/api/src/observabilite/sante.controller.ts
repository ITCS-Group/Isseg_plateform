import { Controller, Get, Header, HttpStatus, Res } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { Public } from '../common/decorators/public.decorator';
import { QuotaRequetes } from '../limitation/quota.decorator';
import { SanteResponseDto, VieResponseDto } from './dto/sante.response.dto';
import { SanteService } from './sante.service';

/**
 * Sondes publiques, pour un répartiteur de charge ou un outil de
 * surveillance. Aucun détail technique : voir `SupervisionController`.
 */
@ApiTags('Santé')
@Public()
// Interrogées en continu, réponse en cache : hors quota.
@QuotaRequetes('aucun')
@Controller({ path: 'health', version: '1' })
export class SanteController {
  constructor(private readonly sante: SanteService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'État de l’API et de ses composants',
    description:
      '`503` seulement si PostgreSQL est indisponible. Redis ou worker absents : `200`, statut `degrade`.',
  })
  @ApiResponse({ status: 200, type: SanteResponseDto })
  @ApiResponse({ status: 503, type: SanteResponseDto })
  async etat(@Res({ passthrough: true }) res: Response): Promise<SanteResponseDto> {
    const etat = await this.sante.lire();
    if (etat.statut === 'indisponible') res.status(HttpStatus.SERVICE_UNAVAILABLE);
    return etat;
  }

  @Get('live')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Le processus répond',
    description: 'Ne dépend d’aucun composant : un échec justifie un redémarrage.',
  })
  @ApiResponse({ status: 200, type: VieResponseDto })
  vie(): VieResponseDto {
    return { statut: 'ok' };
  }
}
