import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import {
  AjouterPiecePublicationDto,
  AttribuerIsbnDto,
  CataloguePublicationsQueryDto,
  DeciderPublicationDto,
  DeposerBibliothequeDto,
  DonnerAvisDto,
  EnregistrerPublicationDto,
  ListPublicationsQueryDto,
  ModifierPublicationDto,
  PaginatedCataloguePublicationsDto,
  PaginatedPublicationsDto,
  PublicationDetailDto,
  PublierDto,
  RetirerPublicationDto,
  VersionPublicationDto,
} from './dto/editions.dto';
import { DecisionEditionsGuard, GestionEditionsGuard, LectureEditionsGuard } from './editions.guards';
import { EditionsService } from './editions.service';

/**
 * Éditions universitaires (chantier E-01). Rôles configurables
 * (`EDITIONS_ROLES_*`) : gardes dédiées. Seul le catalogue des publications
 * parues est ouvert à tout compte authentifié.
 */
@ApiTags('Éditions universitaires')
@ApiBearerAuth('JWT')
@Controller({ path: 'publications', version: '1' })
export class EditionsController {
  constructor(private readonly editions: EditionsService) {}

  @Get('catalogue')
  @ApiOperation({ summary: 'Catalogue des publications parues (tout compte connecté)' })
  @ApiResponse({ status: 200, type: PaginatedCataloguePublicationsDto })
  catalogue(@Query() query: CataloguePublicationsQueryDto): Promise<PaginatedCataloguePublicationsDto> {
    return this.editions.catalogue(query);
  }

  @Get()
  @UseGuards(LectureEditionsGuard)
  @ApiOperation({ summary: 'Publications, les plus récentes d’abord' })
  @ApiResponse({ status: 200, type: PaginatedPublicationsDto })
  lister(@Query() query: ListPublicationsQueryDto): Promise<PaginatedPublicationsDto> {
    return this.editions.lister(query);
  }

  @Get(':id')
  @UseGuards(LectureEditionsGuard)
  @ApiOperation({ summary: 'Détail d’une publication, avec avis et pièces' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: PublicationDetailDto })
  @ApiResponse({ status: 404, description: 'Publication introuvable' })
  detail(@Param('id', ParseUUIDPipe) id: string): Promise<PublicationDetailDto> {
    return this.editions.detail(id);
  }

  @Post()
  @UseGuards(GestionEditionsGuard)
  @ApiOperation({ summary: 'Enregistrer un manuscrit reçu' })
  @ApiResponse({ status: 201, type: PublicationDetailDto })
  enregistrer(
    @Body() dto: EnregistrerPublicationDto,
    @CurrentUser('id') actorId: string,
  ): Promise<PublicationDetailDto> {
    return this.editions.enregistrer(dto, actorId);
  }

  @Put(':id')
  @UseGuards(GestionEditionsGuard)
  @ApiOperation({ summary: 'Remplacer la notice (DEPOSEE ou A_REVISER)' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: PublicationDetailDto })
  @ApiResponse({ status: 409, description: 'État ou version de la publication incompatible' })
  modifier(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ModifierPublicationDto,
    @CurrentUser('id') actorId: string,
  ): Promise<PublicationDetailDto> {
    return this.editions.modifier(id, dto, actorId);
  }

  @Post(':id/pieces')
  @HttpCode(200)
  @UseGuards(GestionEditionsGuard)
  @ApiOperation({
    summary: 'Joindre une pièce déposée par `POST /fichiers`',
    description:
      'MANUSCRIT avant la lecture, RAPPORT_LECTURE pendant, VERSION_FINALE après acceptation.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: PublicationDetailDto })
  @ApiResponse({ status: 409, description: 'État ou version de la publication incompatible' })
  ajouterPiece(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AjouterPiecePublicationDto,
    @CurrentUser('id') actorId: string,
  ): Promise<PublicationDetailDto> {
    return this.editions.ajouterPiece(id, dto, actorId);
  }

  @Post(':id/transmission')
  @HttpCode(200)
  @UseGuards(GestionEditionsGuard)
  @ApiOperation({ summary: 'Transmettre au comité de lecture (manuscrit exigé)' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: PublicationDetailDto })
  @ApiResponse({ status: 409, description: 'État ou version de la publication incompatible' })
  transmettre(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: VersionPublicationDto,
    @CurrentUser('id') actorId: string,
  ): Promise<PublicationDetailDto> {
    return this.editions.transmettre(id, dto, actorId);
  }

  @Post(':id/avis')
  @HttpCode(200)
  @UseGuards(GestionEditionsGuard)
  @ApiOperation({ summary: 'Saisir l’avis d’un membre du comité (un par lecteur et par tour)' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: PublicationDetailDto })
  @ApiResponse({ status: 409, description: 'État ou version de la publication incompatible' })
  donnerAvis(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DonnerAvisDto,
    @CurrentUser('id') actorId: string,
  ): Promise<PublicationDetailDto> {
    return this.editions.donnerAvis(id, dto, actorId);
  }

  @Post(':id/decision')
  @HttpCode(200)
  @UseGuards(DecisionEditionsGuard)
  @ApiOperation({
    summary: 'Enregistrer la décision du comité',
    description:
      'Motif obligatoire pour une révision ou un rejet. Une révision ouvre un nouveau tour.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: PublicationDetailDto })
  @ApiResponse({ status: 409, description: 'État ou version de la publication incompatible' })
  decider(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DeciderPublicationDto,
    @CurrentUser('id') actorId: string,
  ): Promise<PublicationDetailDto> {
    return this.editions.decider(id, dto, actorId);
  }

  @Post(':id/isbn')
  @HttpCode(200)
  @UseGuards(GestionEditionsGuard)
  @ApiOperation({
    summary: 'Attribuer l’ISBN (publication acceptée)',
    description:
      'Numéro attribué par le service, sans API externe. Remplacement avec motif.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: PublicationDetailDto })
  @ApiResponse({ status: 409, description: 'État ou version de la publication incompatible' })
  attribuerIsbn(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AttribuerIsbnDto,
    @CurrentUser('id') actorId: string,
  ): Promise<PublicationDetailDto> {
    return this.editions.attribuerIsbn(id, dto, actorId);
  }

  @Post(':id/publication')
  @HttpCode(200)
  @UseGuards(GestionEditionsGuard)
  @ApiOperation({ summary: 'Publier et archiver (version finale exigée, ISBN selon le type)' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: PublicationDetailDto })
  @ApiResponse({ status: 409, description: 'État ou version de la publication incompatible' })
  publier(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: PublierDto,
    @CurrentUser('id') actorId: string,
  ): Promise<PublicationDetailDto> {
    return this.editions.publier(id, dto, actorId);
  }

  @Post(':id/depot-bibliotheque')
  @HttpCode(200)
  @UseGuards(GestionEditionsGuard)
  @ApiOperation({ summary: 'Enregistrer la copie remise à la Bibliothèque' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: PublicationDetailDto })
  @ApiResponse({ status: 409, description: 'État ou version de la publication incompatible' })
  deposerBibliotheque(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DeposerBibliothequeDto,
    @CurrentUser('id') actorId: string,
  ): Promise<PublicationDetailDto> {
    return this.editions.deposerBibliotheque(id, dto, actorId);
  }

  @Post(':id/retrait')
  @HttpCode(200)
  @UseGuards(GestionEditionsGuard)
  @ApiOperation({ summary: 'Retirer avant publication (motif obligatoire)' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: PublicationDetailDto })
  @ApiResponse({ status: 409, description: 'État ou version de la publication incompatible' })
  retirer(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RetirerPublicationDto,
    @CurrentUser('id') actorId: string,
  ): Promise<PublicationDetailDto> {
    return this.editions.retirer(id, dto, actorId);
  }
}
