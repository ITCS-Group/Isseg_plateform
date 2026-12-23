import { pipeline } from 'node:stream/promises';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Logger,
  Param,
  ParseUUIDPipe,
  Post,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import type { AuthenticatedUser } from '../auth/interfaces/auth.interfaces';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { DepotFichierDto } from './dto/depot-fichier.dto';
import { FichierResponseDto } from './dto/fichier.response.dto';
import { StorageService } from './storage.service';
import type { FichierRecu } from './storage.types';

/**
 * Stockage de fichiers (chantier B-04) : dépôt, métadonnées, contenu.
 *
 * Ouvert à tout utilisateur authentifié (guard JWT global, aucun `@Roles()`).
 * La lecture est réservée au déposant et aux règles que les modules métier
 * enregistrent pour leurs fichiers (aucun passe-droit implicite, ADMIN
 * compris) ; tout refus répond 404.
 * Pas de route de suppression : une pièce déposée fait preuve.
 */
@ApiTags('Fichiers')
@ApiBearerAuth('JWT')
@Controller({ path: 'fichiers', version: '1' })
export class FichiersController {
  private readonly logger = new Logger(FichiersController.name);

  constructor(private readonly storageService: StorageService) {}

  // ── POST /api/v1/fichiers ────────────────────────────────────────────────

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @UseInterceptors(FileInterceptor('fichier'))
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['fichier'],
      properties: {
        fichier: { type: 'string', format: 'binary' },
        entity: { type: 'string', example: 'DossierInscription' },
        entityId: { type: 'string' },
      },
    },
  })
  @ApiOperation({
    summary: 'Déposer un fichier',
    description:
      'Contrôle la taille, le type autorisé et la signature binaire du contenu, calcule ' +
      'l’empreinte SHA-256. L’emplacement de stockage est toujours choisi par le serveur.',
  })
  @ApiResponse({ status: 201, type: FichierResponseDto })
  @ApiResponse({ status: 400, description: 'Fichier absent ou vide, champs invalides' })
  @ApiResponse({ status: 413, description: 'Fichier trop volumineux' })
  @ApiResponse({ status: 415, description: 'Type non autorisé ou contenu non conforme au type' })
  @ApiResponse({
    status: 503,
    description:
      'Stockage non configuré (pilote de STORAGE_DRIVER inutilisable), mal configuré (clé ' +
      'refusée par le fournisseur) ou momentanément indisponible',
  })
  deposer(
    @UploadedFile() fichier: FichierRecu | undefined,
    @Body() dto: DepotFichierDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<FichierResponseDto> {
    return this.storageService.deposer(fichier, dto, user);
  }

  // ── GET /api/v1/fichiers/:id ─────────────────────────────────────────────

  @Get(':id')
  @ApiOperation({ summary: 'Métadonnées d’un fichier' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: FichierResponseDto })
  @ApiResponse({ status: 404, description: 'Fichier introuvable ou non accessible' })
  trouver(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<FichierResponseDto> {
    return this.storageService.trouver(id, user);
  }

  // ── GET /api/v1/fichiers/:id/contenu ─────────────────────────────────────

  @Get(':id/contenu')
  @ApiOperation({
    summary: 'Télécharger le contenu d’un fichier',
    description:
      'Le contenu est lu par le pilote qui l’a écrit (enregistré au dépôt), quel que soit ' +
      'STORAGE_DRIVER. Pilote local : le contenu est transmis directement. Pilotes Supabase et S3 : ' +
      'redirection 302 vers une URL signée de courte durée. Chaque accès est journalisé.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, description: 'Contenu du fichier' })
  @ApiResponse({ status: 302, description: 'Redirection vers une URL signée' })
  @ApiResponse({ status: 404, description: 'Fichier introuvable ou non accessible' })
  @ApiResponse({
    status: 503,
    description:
      'Pilote qui a écrit le fichier non configuré sur ce serveur, mal configuré ou ' +
      'momentanément indisponible',
  })
  async contenu(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
    @Res() res: Response,
  ): Promise<void> {
    const { fichier, acces } = await this.storageService.ouvrirContenu(id, user);

    // Contenu personnel : jamais mis en cache par un intermédiaire.
    res.setHeader('Cache-Control', 'private, no-store');

    if (acces.mode === 'redirection') {
      res.redirect(HttpStatus.FOUND, acces.url);
      return;
    }

    // `attachment` encode le nom (RFC 6266) ; le type est celui confirmé par
    // la signature binaire au dépôt, pas celui déduit de l'extension.
    res.attachment(fichier.nomOriginal);
    res.setHeader('Content-Type', fichier.typeMime);
    res.setHeader('Content-Length', String(fichier.taille));
    res.status(HttpStatus.OK);

    try {
      await pipeline(acces.flux, res);
    } catch (erreur) {
      // En-têtes déjà envoyés : on ne peut plus répondre en JSON, on coupe.
      this.logger.warn(
        `Transmission interrompue du fichier ${id} (${erreur instanceof Error ? erreur.name : 'erreur'})`,
      );
      res.destroy();
    }
  }
}
