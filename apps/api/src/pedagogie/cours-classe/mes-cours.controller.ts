import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { PaginatedMesCoursDto } from './dto/mes-cours.dto';
import { MesCoursService } from './mes-cours.service';

@ApiTags('Pédagogie — Cours/Classe')
@ApiBearerAuth('JWT')
@Roles('ETUDIANT')
@Controller({ path: 'cours-classes', version: '1' })
export class MesCoursController {
  constructor(private readonly mesCours: MesCoursService) {}

  // ── GET /api/v1/cours-classes/mes-cours ──────────────────────────────────

  @Get('mes-cours')
  @ApiOperation({
    summary: 'Mes cours de l’année universitaire active (étudiant connecté, paginé)',
    description:
      'Cours approuvés de la classe de l’étudiant, avec leur adresse Moodle quand elle est disponible. ' +
      'Liste vide sans inscription active cette année.',
  })
  @ApiResponse({ status: 200, type: PaginatedMesCoursDto })
  @ApiResponse({ status: 403, description: 'Réservé au rôle ETUDIANT' })
  lister(@Query() query: PaginationDto, @CurrentUser('id') userId: string): Promise<PaginatedMesCoursDto> {
    return this.mesCours.lister(userId, query);
  }
}
