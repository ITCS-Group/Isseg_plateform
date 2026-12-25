import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../auth/interfaces/auth.interfaces';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Public } from '../common/decorators/public.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { QuotaRequetes } from '../limitation/quota.decorator';
import { ROLE_ADMIN_DOCUMENTS } from './documents.roles';
import { DocumentsService } from './documents.service';
import {
  DemandeDemonstrationDto,
  DocumentDetailResponseDto,
  ListDocumentsQueryDto,
  PaginatedDocumentResponseDto,
  RevoquerDocumentDto,
  VerificationDocumentResponseDto,
} from './dto/document.dto';

/**
 * Documents numérotés générés en PDF (chantier B-06a).
 *
 * Les documents sont demandés par les modules métier
 * (`DocumentsService.demander`) ; ce contrôleur n'expose que le suivi,
 * la relance, la révocation, un document de démonstration et la vérification
 * publique.
 */
@ApiTags('Documents')
@Controller({ path: 'documents', version: '1' })
export class DocumentsController {
  constructor(private readonly documents: DocumentsService) {}

  // ── GET /api/v1/documents/verification/:jeton (public) ───────────────────

  @Get('verification/:jeton')
  @Public()
  @QuotaRequetes('verification')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: "Vérifier l'authenticité d'un document (public)",
    description:
      'Jeton lu dans le QR code imprimé. Renvoie le numéro, le type, la date, l’empreinte ' +
      'SHA-256 du PDF authentique, sa validité et sa date de révocation éventuelle ; jamais le ' +
      'contenu, le titulaire ni le motif de révocation. ' +
      'Limité à 20 requêtes par minute et par IP, sauf configuration contraire.',
  })
  @ApiParam({ name: 'jeton' })
  @ApiResponse({ status: 200, type: VerificationDocumentResponseDto })
  @ApiResponse({ status: 404, description: 'Jeton inconnu' })
  @ApiResponse({ status: 429, description: 'Trop de requêtes' })
  verifier(@Param('jeton') jeton: string): Promise<VerificationDocumentResponseDto> {
    return this.documents.verifier(jeton);
  }

  // ── GET /api/v1/documents (ADMIN) ────────────────────────────────────────

  @Get()
  @Roles(ROLE_ADMIN_DOCUMENTS)
  @ApiBearerAuth('JWT')
  @ApiOperation({
    summary: 'Lister les documents générés (paginé, plus récents d’abord)',
    description: 'Métadonnées uniquement : jamais les données du document.',
  })
  @ApiResponse({ status: 200, type: PaginatedDocumentResponseDto })
  @ApiResponse({ status: 403, description: 'Rôle ADMIN requis' })
  findAll(@Query() query: ListDocumentsQueryDto): Promise<PaginatedDocumentResponseDto> {
    return this.documents.findAll(query);
  }

  // ── POST /api/v1/documents/demonstration (ADMIN) ─────────────────────────

  @Post('demonstration')
  @QuotaRequetes('sensible')
  @Roles(ROLE_ADMIN_DOCUMENTS)
  @ApiBearerAuth('JWT')
  @ApiOperation({
    summary: 'Demander un document de démonstration',
    description:
      'Modèle DEMONSTRATION_V1 (titre + texte), pour éprouver la chaîne numérotation → worker ' +
      '→ archivage → vérification sans module métier. Journalisé (CREATE).',
  })
  @ApiResponse({ status: 201, type: DocumentDetailResponseDto })
  @ApiResponse({ status: 404, description: 'Registre introuvable' })
  @ApiResponse({ status: 409, description: 'Registre inactif' })
  demonstration(
    @Body() dto: DemandeDemonstrationDto,
    @CurrentUser('id') actorId: string,
  ): Promise<DocumentDetailResponseDto> {
    return this.documents.demanderDemonstration(dto, actorId);
  }

  // ── GET /api/v1/documents/:id ────────────────────────────────────────────

  @Get(':id')
  @ApiBearerAuth('JWT')
  @ApiOperation({
    summary: "Métadonnées d'un document",
    description:
      'Demandeur, ADMIN et lecteurs ouverts par le module métier du modèle. Le PDF se ' +
      'télécharge par GET /fichiers/:fichierId/contenu.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: DocumentDetailResponseDto })
  @ApiResponse({ status: 404, description: 'Document introuvable ou non accessible' })
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<DocumentDetailResponseDto> {
    return this.documents.findOne(id, user);
  }

  // ── POST /api/v1/documents/:id/relancer (ADMIN) ──────────────────────────

  @Post(':id/relancer')
  @QuotaRequetes('sensible')
  @Roles(ROLE_ADMIN_DOCUMENTS)
  @ApiBearerAuth('JWT')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Relancer la génération d’un document en échec',
    description: 'ECHEC → DEMANDE, même numéro, nouvel événement de génération. Journalisé (UPDATE).',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: DocumentDetailResponseDto })
  @ApiResponse({ status: 404, description: 'Document introuvable' })
  @ApiResponse({ status: 409, description: "Le document n'est pas en ECHEC, ou est révoqué" })
  relancer(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') actorId: string,
  ): Promise<DocumentDetailResponseDto> {
    return this.documents.relancer(id, actorId);
  }

  // ── POST /api/v1/documents/:id/revocation (ADMIN) ────────────────────────

  @Post(':id/revocation')
  @Roles(ROLE_ADMIN_DOCUMENTS)
  @ApiBearerAuth('JWT')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Révoquer un document (définitif)',
    description:
      'Le document garde son numéro et son PDF archivé, mais la vérification publique le déclare ' +
      'non valide. Motif obligatoire, lisible par les lecteurs du document. Journalisé (UPDATE).',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: DocumentDetailResponseDto })
  @ApiResponse({ status: 404, description: 'Document introuvable' })
  @ApiResponse({ status: 409, description: 'Document déjà révoqué' })
  revoquer(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RevoquerDocumentDto,
    @CurrentUser('id') actorId: string,
  ): Promise<DocumentDetailResponseDto> {
    return this.documents.revoquerParAdmin(id, dto.motif, actorId);
  }
}
