import {
  Body,
  CanActivate,
  Controller,
  ExecutionContext,
  ForbiddenException,
  Get,
  Injectable,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import {
  CreerPieceExigeeDto,
  CreerTypeDepenseDto,
  ListTypesDepenseQueryDto,
  ModifierPieceExigeeDto,
  ModifierTypeDepenseDto,
  PaginatedTypesDepenseResponseDto,
  PieceExigeeResponseDto,
  TypeDepenseResponseDto,
} from './dto/types-depense.dto';
import { TypesDepenseService } from './types-depense.service';

function verifier(context: ExecutionContext, roles: readonly string[], action: string): boolean {
  const user = context.switchToHttp().getRequest<{ user?: AuthenticatedUser }>().user;
  if (!user?.roles?.some((role) => roles.includes(role))) {
    throw new ForbiddenException(`Accès refusé. Rôle(s) autorisé(s) à ${action} : ${roles.join(', ')}`);
  }
  return true;
}

/** Tenue du référentiel (`ENGAGEMENT_TYPES_ROLES_GESTION`). */
@Injectable()
export class GestionTypesDepenseGuard implements CanActivate {
  constructor(private readonly types: TypesDepenseService) {}

  canActivate(context: ExecutionContext): boolean {
    return verifier(context, this.types.rolesGestion(), 'gérer les types de dépense');
  }
}

/** Consultation : gestionnaires et acteurs de la chaîne de dépense. */
@Injectable()
export class LectureTypesDepenseGuard implements CanActivate {
  constructor(private readonly types: TypesDepenseService) {}

  canActivate(context: ExecutionContext): boolean {
    return verifier(context, this.types.rolesLecture(), 'consulter les types de dépense');
  }
}

/**
 * Référentiel des types de dépense et des pièces exigées (chantier F-03).
 * Rôles configurables : gardes dédiées, `@Roles()` vide.
 */
@ApiTags('Finance — Types de dépense')
@ApiBearerAuth('JWT')
@Roles()
@ApiResponse({ status: 403, description: 'Rôle non autorisé' })
@Controller({ path: 'types-depense', version: '1' })
export class TypesDepenseController {
  constructor(private readonly types: TypesDepenseService) {}

  @Get()
  @UseGuards(LectureTypesDepenseGuard)
  @ApiOperation({ summary: 'Types de dépense et leurs pièces exigées (filtres, recherche, paginé)' })
  @ApiResponse({ status: 200, type: PaginatedTypesDepenseResponseDto })
  lister(@Query() query: ListTypesDepenseQueryDto): Promise<PaginatedTypesDepenseResponseDto> {
    return this.types.lister(query);
  }

  @Get(':id')
  @UseGuards(LectureTypesDepenseGuard)
  @ApiOperation({ summary: 'Un type de dépense et ses pièces exigées' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: TypeDepenseResponseDto })
  @ApiResponse({ status: 404, description: 'Type de dépense introuvable' })
  detail(@Param('id', ParseUUIDPipe) id: string): Promise<TypeDepenseResponseDto> {
    return this.types.detail(id);
  }

  @Post()
  @UseGuards(GestionTypesDepenseGuard)
  @ApiOperation({ summary: 'Créer un type de dépense' })
  @ApiBody({ type: CreerTypeDepenseDto })
  @ApiResponse({ status: 201, type: TypeDepenseResponseDto })
  @ApiResponse({ status: 409, description: 'Code déjà utilisé' })
  creer(
    @Body() dto: CreerTypeDepenseDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<TypeDepenseResponseDto> {
    return this.types.creer(dto, user.id);
  }

  @Patch(':id')
  @UseGuards(GestionTypesDepenseGuard)
  @ApiOperation({ summary: 'Modifier ou désactiver un type de dépense (code immuable, aucune suppression)' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: ModifierTypeDepenseDto })
  @ApiResponse({ status: 200, type: TypeDepenseResponseDto })
  modifier(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ModifierTypeDepenseDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<TypeDepenseResponseDto> {
    return this.types.modifier(id, dto, user.id);
  }

  @Post(':id/pieces')
  @UseGuards(GestionTypesDepenseGuard)
  @ApiOperation({ summary: 'Ajouter une pièce exigée au type de dépense' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: CreerPieceExigeeDto })
  @ApiResponse({ status: 201, type: PieceExigeeResponseDto })
  @ApiResponse({ status: 409, description: 'Code déjà utilisé dans ce type' })
  ajouterPiece(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreerPieceExigeeDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<PieceExigeeResponseDto> {
    return this.types.ajouterPiece(id, dto, user.id);
  }

  @Patch(':id/pieces/:pieceId')
  @UseGuards(GestionTypesDepenseGuard)
  @ApiOperation({ summary: 'Modifier ou désactiver une pièce exigée (code immuable, aucune suppression)' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiParam({ name: 'pieceId', format: 'uuid' })
  @ApiBody({ type: ModifierPieceExigeeDto })
  @ApiResponse({ status: 200, type: PieceExigeeResponseDto })
  modifierPiece(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('pieceId', ParseUUIDPipe) pieceId: string,
    @Body() dto: ModifierPieceExigeeDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<PieceExigeeResponseDto> {
    return this.types.modifierPiece(id, pieceId, dto, user.id);
  }
}
