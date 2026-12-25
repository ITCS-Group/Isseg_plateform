import { hostname } from 'node:os';
import { Controller, Get, Header } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { Roles } from '../common/decorators/roles.decorator';
import { PrismaService } from '../database/prisma/prisma.service';
import { SupervisionResponseDto } from './dto/supervision.response.dto';
import { MesuresHttp } from './mesures-http';
import { SondesService } from './sondes.service';

const DEMARREE_LE = new Date().toISOString();

/**
 * Mesures d'exploitation, réservées à `ADMIN` comme le suivi de l'outbox. Des
 * nombres et des motifs de routes : ni requête SQL, ni donnée métier, ni
 * adresse de serveur.
 */
@ApiTags('Santé')
@ApiBearerAuth('JWT')
@Roles('ADMIN')
@Controller({ path: 'supervision', version: '1' })
export class SupervisionController {
  constructor(
    private readonly mesures: MesuresHttp,
    private readonly sondes: SondesService,
    private readonly prisma: PrismaService,
  ) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Mesures de l’API, de PostgreSQL, de Redis, des files et de l’outbox',
    description: 'Un composant qui ne répond pas vaut `null`, sans empêcher la lecture des autres.',
  })
  @ApiResponse({ status: 200, type: SupervisionResponseDto })
  @ApiResponse({ status: 403, description: 'Rôle ADMIN requis' })
  async lire(): Promise<SupervisionResponseDto> {
    const siUtilise = <T>(sonde: () => Promise<T>): Promise<T | null> =>
      this.sondes.redisUtilise ? sonde().catch(() => null) : Promise.resolve(null);

    const [postgresql, redis, files, outbox] = await Promise.all([
      Promise.all([this.sondes.postgresql(), this.sondes.pool()])
        .then(([latenceMs, pool]) => ({ latenceMs, pool, requetesLentes: this.prisma.requetesLentes }))
        .catch(() => null),
      siUtilise(() => this.sondes.redis()),
      siUtilise(() => this.sondes.files()),
      this.sondes.outbox().catch(() => null),
    ]);
    return {
      instance: `${hostname()}:${process.pid}`,
      demarreeLe: DEMARREE_LE,
      http: this.mesures.lire(),
      postgresql,
      redis,
      files,
      outbox,
    };
  }
}
