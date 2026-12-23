import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { ROLE_ECRITURE_REFERENTIELS, ROLES_LECTURE_REFERENTIELS } from '../academic.roles';
import { ClasseService } from './classe.service';
import { ClasseResponseDto, PaginatedClasseResponseDto } from './dto/classe.response.dto';
import { CreateClasseDto } from './dto/create-classe.dto';
import { ListClasseQueryDto } from './dto/list-classe-query.dto';
import { UpdateClasseDto } from './dto/update-classe.dto';

@ApiTags('Référentiels académiques — Classes')
@ApiBearerAuth('JWT')
@Roles(...ROLES_LECTURE_REFERENTIELS)
@Controller({ path: 'classes', version: '1' })
export class ClasseController {
  constructor(private readonly classeService: ClasseService) {}

  // ── GET /api/v1/classes ──────────────────────────────────────────────────

  @Get()
  @ApiOperation({
    summary: 'Lister les classes (paginé, filtrable par filière et niveau)',
    description: 'Un CHEF_DEPARTEMENT ne voit que les classes des filières de son périmètre (B-03).',
  })
  @ApiResponse({ status: 200, type: PaginatedClasseResponseDto })
  findAll(
    @Query() query: ListClasseQueryDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<PaginatedClasseResponseDto> {
    return this.classeService.findAll(query, user);
  }

  // ── GET /api/v1/classes/:id ──────────────────────────────────────────────

  @Get(':id')
  @ApiOperation({ summary: 'Récupérer une classe par UUID' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: ClasseResponseDto })
  @ApiResponse({ status: 404, description: 'Classe introuvable ou hors périmètre' })
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<ClasseResponseDto> {
    return this.classeService.findOne(id, user);
  }

  // ── POST /api/v1/classes ─────────────────────────────────────────────────

  @Post()
  @Roles(ROLE_ECRITURE_REFERENTIELS)
  @ApiOperation({ summary: 'Créer une classe' })
  @ApiBody({ type: CreateClasseDto })
  @ApiResponse({ status: 201, type: ClasseResponseDto })
  @ApiResponse({ status: 404, description: 'Filière introuvable' })
  @ApiResponse({ status: 409, description: 'Code de classe déjà utilisé' })
  create(
    @Body() dto: CreateClasseDto,
    @CurrentUser('id') actorId: string,
  ): Promise<ClasseResponseDto> {
    return this.classeService.create(dto, actorId);
  }

  // ── PATCH /api/v1/classes/:id ────────────────────────────────────────────

  @Patch(':id')
  @Roles(ROLE_ECRITURE_REFERENTIELS)
  @ApiOperation({ summary: 'Modifier une classe' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiBody({ type: UpdateClasseDto })
  @ApiResponse({ status: 200, type: ClasseResponseDto })
  @ApiResponse({ status: 404, description: 'Classe ou filière introuvable' })
  @ApiResponse({ status: 409, description: 'Code de classe déjà utilisé' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateClasseDto,
    @CurrentUser('id') actorId: string,
  ): Promise<ClasseResponseDto> {
    return this.classeService.update(id, dto, actorId);
  }

  // ── DELETE /api/v1/classes/:id ───────────────────────────────────────────

  @Delete(':id')
  @Roles(ROLE_ECRITURE_REFERENTIELS)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary: 'Supprimer une classe',
    description:
      'Refusé si la classe porte des inscriptions, des dossiers d\'inscription ou des cours.',
  })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 204, description: 'Classe supprimée' })
  @ApiResponse({ status: 404, description: 'Classe introuvable' })
  @ApiResponse({ status: 409, description: 'Classe encore référencée' })
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('id') actorId: string,
  ): Promise<void> {
    return this.classeService.remove(id, actorId);
  }
}
