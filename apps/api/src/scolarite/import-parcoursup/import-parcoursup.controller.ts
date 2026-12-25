import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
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
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import type { FichierRecu } from '../../storage/storage.types';
import {
  ApplicationImportParcoursupResponseDto,
  DeposerImportParcoursupDto,
  DepotImportParcoursupResponseDto,
  ImportParcoursupDetailResponseDto,
  LigneParcoursupResponseDto,
  ListImportsParcoursupQueryDto,
  ListLignesParcoursupQueryDto,
  MotifImportParcoursupDto,
  PaginatedImportsParcoursupResponseDto,
  PaginatedLignesParcoursupResponseDto,
} from './dto/import-parcoursup.dto';
import { ImportParcoursupService } from './import-parcoursup.service';

/**
 * Import des fichiers d'export Parcoursup (chantier S-02). Dépôt, écart,
 * validation, application et abandon : Scolarité seule, propriétaire du
 * référentiel étudiant ; lecture : Scolarité et administration.
 */
@ApiTags('Imports Parcoursup')
@ApiBearerAuth('JWT')
@Roles('SCOLARITE', 'ADMIN')
@Controller({ path: 'imports-parcoursup', version: '1' })
export class ImportParcoursupController {
  constructor(private readonly service: ImportParcoursupService) {}

  @Post()
  @Roles('SCOLARITE')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(FileInterceptor('fichier'))
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['fichier', 'anneeId'],
      properties: {
        fichier: { type: 'string', format: 'binary' },
        anneeId: { type: 'string', format: 'uuid' },
        classeParDefautId: { type: 'string', format: 'uuid' },
      },
    },
  })
  @ApiOperation({
    summary: 'Déposer et analyser un export Parcoursup (CSV)',
    description:
      'Ne crée aucun étudiant ni dossier : renvoie le bilan des lignes. Idempotent : un fichier ' +
      'dont l’import est encore ouvert est renvoyé avec `nouveau: false`.',
  })
  @ApiResponse({ status: 200, type: DepotImportParcoursupResponseDto })
  @ApiResponse({ status: 400, description: 'Fichier absent ou vide, champs invalides' })
  @ApiResponse({ status: 404, description: 'Année universitaire ou classe introuvable' })
  @ApiResponse({ status: 413, description: 'Fichier trop volumineux' })
  @ApiResponse({ status: 415, description: 'Classeur Excel ou fichier qui n’est pas du CSV' })
  @ApiResponse({ status: 422, description: 'Colonnes absentes ou en double, trop de lignes' })
  deposer(
    @UploadedFile() fichier: FichierRecu | undefined,
    @Body() dto: DeposerImportParcoursupDto,
    @CurrentUser('id') actorId: string,
  ): Promise<DepotImportParcoursupResponseDto> {
    return this.service.deposer(fichier, dto, actorId);
  }

  @Get()
  @ApiOperation({ summary: 'Imports Parcoursup, les plus récents d’abord, avec leur bilan' })
  @ApiResponse({ status: 200, type: PaginatedImportsParcoursupResponseDto })
  lister(
    @Query() query: ListImportsParcoursupQueryDto,
  ): Promise<PaginatedImportsParcoursupResponseDto> {
    return this.service.lister(query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Rapport de réconciliation d’un import' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: ImportParcoursupDetailResponseDto })
  trouver(@Param('id', ParseUUIDPipe) id: string): Promise<ImportParcoursupDetailResponseDto> {
    return this.service.trouver(id);
  }

  @Get(':id/lignes')
  @ApiOperation({ summary: 'Lignes d’un import et leur sort (consultation journalisée)' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: PaginatedLignesParcoursupResponseDto })
  listerLignes(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: ListLignesParcoursupQueryDto,
    @CurrentUser('id') actorId: string,
  ): Promise<PaginatedLignesParcoursupResponseDto> {
    return this.service.listerLignes(id, query, actorId);
  }

  @Post(':id/lignes/:ligneId/ecart')
  @Roles('SCOLARITE')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Écarter une ligne avant la validation (motif obligatoire)' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiParam({ name: 'ligneId', format: 'uuid' })
  @ApiResponse({ status: 200, type: LigneParcoursupResponseDto })
  @ApiResponse({ status: 409, description: 'Import déjà validé ou ligne qui n’est pas à importer' })
  ecarter(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('ligneId', ParseUUIDPipe) ligneId: string,
    @Body() dto: MotifImportParcoursupDto,
    @CurrentUser('id') actorId: string,
  ): Promise<LigneParcoursupResponseDto> {
    return this.service.ecarter(id, ligneId, dto.motif, actorId);
  }

  @Post(':id/validation')
  @Roles('SCOLARITE')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Valider l’import : autorise la création des étudiants et des dossiers',
    description: 'Ne crée rien par elle-même : appeler ensuite `POST /:id/application`.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: ImportParcoursupDetailResponseDto })
  @ApiResponse({ status: 409, description: 'Import déjà validé, terminé ou abandonné' })
  @ApiResponse({ status: 422, description: 'Aucune ligne à importer' })
  valider(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') actorId: string,
  ): Promise<ImportParcoursupDetailResponseDto> {
    return this.service.valider(id, actorId);
  }

  @Post(':id/application')
  @Roles('SCOLARITE')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Appliquer le lot suivant d’un import validé',
    description:
      'Crée les étudiants (compte inactif) et les dossiers BROUILLON. À rappeler tant que ' +
      '`restantes` n’est pas nul. Peut être rejouée après une coupure, sans doublon.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: ApplicationImportParcoursupResponseDto })
  @ApiResponse({ status: 409, description: 'Import non validé ou abandonné' })
  appliquer(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') actorId: string,
  ): Promise<ApplicationImportParcoursupResponseDto> {
    return this.service.appliquer(id, actorId);
  }

  @Post(':id/abandon')
  @Roles('SCOLARITE')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Abandonner un import non validé (motif obligatoire)' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: ImportParcoursupDetailResponseDto })
  @ApiResponse({ status: 409, description: 'Import déjà validé, terminé ou abandonné' })
  abandonner(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: MotifImportParcoursupDto,
    @CurrentUser('id') actorId: string,
  ): Promise<ImportParcoursupDetailResponseDto> {
    return this.service.abandonner(id, dto.motif, actorId);
  }
}
