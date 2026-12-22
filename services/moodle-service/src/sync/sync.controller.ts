import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import {
  SyncCategorieDto,
  SyncCoursDto,
  SyncDesinscriptionDto,
  SyncInscriptionDto,
  SyncUtilisateurDto,
} from './dto/sync.dto';
import {
  ResultatCreation,
  ResultatDesinscription,
  ResultatInscription,
  ResultatUtilisateur,
  SyncService,
} from './sync.service';

/**
 * Routes de synchronisation ISSEG → Moodle, appelées uniquement par le
 * worker (file `moodle-sync`). Toutes protégées par la garde globale du
 * secret de service (en-tête `X-Service-Token`), toutes idempotentes.
 * Succès : HTTP 200 (y compris quand rien n'a changé). Erreurs : 400 (corps
 * invalide), 401 (secret), 422 (définitive), 503 (transitoire).
 */
@Controller('sync')
export class SyncController {
  constructor(private readonly sync: SyncService) {}

  @Post('utilisateurs')
  @HttpCode(HttpStatus.OK)
  utilisateurs(@Body() dto: SyncUtilisateurDto): Promise<ResultatUtilisateur> {
    return this.sync.syncUtilisateur(dto);
  }

  @Post('categories')
  @HttpCode(HttpStatus.OK)
  categories(@Body() dto: SyncCategorieDto): Promise<ResultatCreation> {
    return this.sync.syncCategorie(dto);
  }

  @Post('cours')
  @HttpCode(HttpStatus.OK)
  cours(@Body() dto: SyncCoursDto): Promise<ResultatCreation> {
    return this.sync.syncCours(dto);
  }

  @Post('inscriptions')
  @HttpCode(HttpStatus.OK)
  inscriptions(@Body() dto: SyncInscriptionDto): Promise<ResultatInscription> {
    return this.sync.inscrire(dto);
  }

  @Post('desinscriptions')
  @HttpCode(HttpStatus.OK)
  desinscriptions(@Body() dto: SyncDesinscriptionDto): Promise<ResultatDesinscription> {
    return this.sync.desinscrire(dto);
  }
}
