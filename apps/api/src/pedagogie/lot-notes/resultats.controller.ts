import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { PaginatedResultatsResponseDto } from './dto/publication-notes.response.dto';
import { PublicationNotesService } from './publication-notes.service';

/**
 * Résultats publiés de l'étudiant connecté (N-04). Réservé au rôle ETUDIANT :
 * un étudiant ne voit que ses propres notes, et seulement celles des lots
 * publiés par le Grand Conseil.
 */
@ApiTags('Pédagogie — Résultats publiés (étudiant)')
@ApiBearerAuth('JWT')
@Roles('ETUDIANT')
@Controller({ path: 'resultats', version: '1' })
export class ResultatsController {
  constructor(private readonly publication: PublicationNotesService) {}

  @Get()
  @ApiOperation({
    summary: 'Consulter ses notes publiées, par cours (N-04)',
    description:
      'Lots publiés dont l’étudiant fait partie, les plus récents d’abord. La première consultation ' +
      'd’un lot est datée (preuve de communication) et journalisée.',
  })
  @ApiResponse({ status: 200, type: PaginatedResultatsResponseDto })
  findMine(
    @Query() query: PaginationDto,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<PaginatedResultatsResponseDto> {
    return this.publication.resultatsEtudiant(query, user);
  }
}
