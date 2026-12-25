import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { QuotaRequetes } from '../limitation/quota.decorator';
import {
  ResynchronisationMoodleResponseDto,
  ResynchroniserMoodleDto,
} from './dto/resynchroniser-moodle.dto';
import { ResynchronisationMoodleService } from './resynchronisation-moodle.service';

@ApiTags('LMS Moodle')
@ApiBearerAuth('JWT')
@Roles('ADMIN')
@Controller({ path: 'moodle', version: '1' })
export class MoodleController {
  constructor(private readonly resynchronisation: ResynchronisationMoodleService) {}

  // ── POST /api/v1/moodle/resynchroniser ────────────────────────────────────

  @Post('resynchroniser')
  @QuotaRequetes('sensible')
  @Roles('ADMIN')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({
    summary: "Relancer la synchronisation Moodle d'un compte ou d'un cours-classe",
    description:
      'Réémet les événements de synchronisation (traités ensuite par le worker). ' +
      'Opération journalisée.',
  })
  @ApiBody({ type: ResynchroniserMoodleDto })
  @ApiResponse({ status: 202, type: ResynchronisationMoodleResponseDto })
  @ApiResponse({ status: 404, description: 'Compte ou cours-classe introuvable' })
  @ApiResponse({ status: 409, description: 'Synchronisation Moodle désactivée' })
  @ApiResponse({
    status: 422,
    description: 'Compte sans rôle ETUDIANT ni ENSEIGNANT, ou cours non approuvé',
  })
  resynchroniser(
    @Body() dto: ResynchroniserMoodleDto,
    @CurrentUser('id') actorId: string,
  ): Promise<ResynchronisationMoodleResponseDto> {
    return this.resynchronisation.resynchroniser(dto, actorId);
  }
}
