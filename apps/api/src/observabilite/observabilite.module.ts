import { Module } from '@nestjs/common';
import { MesuresHttp } from './mesures-http';
import { SanteController } from './sante.controller';
import { SanteService } from './sante.service';
import { SondesService } from './sondes.service';
import { SupervisionController } from './supervision.controller';

/**
 * Observabilité de l'API (P1.1). Le journal et le suivi des requêtes sont
 * branchés dans `main.ts` : ils entourent toute l'application.
 */
@Module({
  controllers: [SanteController, SupervisionController],
  providers: [MesuresHttp, SondesService, SanteService],
})
export class ObservabiliteModule {}
