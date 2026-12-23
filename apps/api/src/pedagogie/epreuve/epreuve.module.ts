import { Module } from '@nestjs/common';
import { PerimetreModule } from '../../academic/perimetre/perimetre.module';
import { EpreuveController } from './epreuve.controller';
import { EpreuveService } from './epreuve.service';

/**
 * Module Epreuve (Pédagogie).
 *
 * PrismaService est fourni globalement par PrismaModule (@Global).
 */
@Module({
  // Filtre de périmètre des lectures (B-03).
  imports: [PerimetreModule],
  controllers: [EpreuveController],
  providers: [EpreuveService],
  exports: [EpreuveService],
})
export class EpreuveModule {}
