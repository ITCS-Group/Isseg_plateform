import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBody,
  ApiConsumes,
  ApiExcludeController,
  ApiOperation,
  ApiParam,
  ApiResponse,
} from '@nestjs/swagger';
import { Public } from '../common/decorators/public.decorator';
import { QuotaRequetes } from '../limitation/quota.decorator';
import type { FichierRecu } from '../storage/storage.types';
import { DocumentsInterneService, type EtatDocument } from './documents-interne.service';
import { ContenuDocumentDto, DepotDocumentDto, EchecDocumentDto } from './dto/interne.dto';
import { JetonServiceGuard } from './jeton-service.guard';

/**
 * Routes internes du worker de génération PDF (B-06b), hors Swagger public.
 *
 * `@Public()` pour le guard JWT (le worker n'a pas de compte utilisateur) :
 * la protection est `JetonServiceGuard` (secret partagé, en-tête
 * `X-Service-Token`). Pas de limitation de débit : la génération d'un lot de
 * relevés enchaîne les appels depuis une seule IP, et le secret (32
 * caractères au moins en production) rend la force brute illusoire.
 */
@ApiExcludeController()
@Public()
@QuotaRequetes('aucun')
@UseGuards(JetonServiceGuard)
@Controller({ path: 'interne/documents', version: '1' })
export class DocumentsInterneController {
  constructor(private readonly interne: DocumentsInterneService) {}

  @Get(':id/contenu')
  @ApiOperation({ summary: 'Contenu à mettre en page (worker)' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: ContenuDocumentDto })
  contenu(@Param('id', ParseUUIDPipe) id: string): Promise<ContenuDocumentDto> {
    return this.interne.contenu(id);
  }

  @Post(':id/fichier')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(FileInterceptor('fichier'))
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['fichier', 'sha256'],
      properties: { fichier: { type: 'string', format: 'binary' }, sha256: { type: 'string' } },
    },
  })
  @ApiOperation({ summary: 'Déposer le PDF généré (worker) — idempotent' })
  deposer(
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile() fichier: FichierRecu | undefined,
    @Body() dto: DepotDocumentDto,
  ): Promise<EtatDocument> {
    return this.interne.deposerFichier(id, fichier, dto.sha256);
  }

  @Post(':id/echec')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Signaler un échec définitif (worker) — idempotent' })
  echec(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: EchecDocumentDto,
  ): Promise<EtatDocument> {
    return this.interne.signalerEchec(id, dto.motif);
  }
}
