import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { PaginationDto } from '../common/dto/pagination.dto';
import { ROLE_ADMIN_DOCUMENTS } from './documents.roles';
import {
  CreerRegistreDto,
  ModifierRegistreDto,
  PaginatedRegistreResponseDto,
  RegistreResponseDto,
} from './dto/registre.dto';
import { RegistresService } from './registres.service';

/** Registres de numérotation (chantier B-06a). Toutes les routes : `ADMIN`. */
@ApiTags('Documents — numérotation')
@ApiBearerAuth('JWT')
@Roles(ROLE_ADMIN_DOCUMENTS)
@Controller({ path: 'registres-numerotation', version: '1' })
export class RegistresController {
  constructor(private readonly registres: RegistresService) {}

  @Get()
  @ApiOperation({ summary: 'Lister les registres de numérotation (paginé)' })
  @ApiResponse({ status: 200, type: PaginatedRegistreResponseDto })
  @ApiResponse({ status: 403, description: 'Rôle ADMIN requis' })
  findAll(@Query() query: PaginationDto): Promise<PaginatedRegistreResponseDto> {
    return this.registres.findAll(query);
  }

  @Post()
  @ApiOperation({
    summary: 'Créer un registre',
    description:
      'Numéros de la forme <préfixe>-<année>-<séquence> (hypothèse V1), séquence remise à 1 ' +
      'chaque 1er janvier. Le préfixe et le nombre de chiffres ne se modifient plus ensuite.',
  })
  @ApiResponse({ status: 201, type: RegistreResponseDto })
  @ApiResponse({ status: 409, description: 'Code déjà utilisé' })
  creer(
    @Body() dto: CreerRegistreDto,
    @CurrentUser('id') actorId: string,
  ): Promise<RegistreResponseDto> {
    return this.registres.creer(dto, actorId);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Modifier le libellé ou activer / désactiver un registre' })
  @ApiParam({ name: 'id', format: 'uuid' })
  @ApiResponse({ status: 200, type: RegistreResponseDto })
  @ApiResponse({ status: 404, description: 'Registre introuvable' })
  modifier(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ModifierRegistreDto,
    @CurrentUser('id') actorId: string,
  ): Promise<RegistreResponseDto> {
    return this.registres.modifier(id, dto, actorId);
  }
}
