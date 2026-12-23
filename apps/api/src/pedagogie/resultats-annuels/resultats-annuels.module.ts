import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PerimetreModule } from '../../academic/perimetre/perimetre.module';
import { MaquettesCoursController, ParametresCalculController } from './parametres-calcul.controller';
import { ParametresCalculService } from './parametres-calcul.service';
import type { ConfigResultats } from './resultats-annuels.config';
import { ResultatsAnnuelsController } from './resultats-annuels.controller';
import { CONFIG_RESULTATS, ResultatsAnnuelsService } from './resultats-annuels.service';

/**
 * Module ResultatsAnnuels (Pédagogie, chantier N-07) : paramètres de calcul
 * et maquette des cours (DGA Études), calcul et consultation des résultats
 * annuels. `ResultatsAnnuelsService` est exporté pour les relevés (N-08).
 *
 * PrismaService et AuditService sont fournis globalement.
 */
@Module({
  imports: [PerimetreModule],
  controllers: [ParametresCalculController, MaquettesCoursController, ResultatsAnnuelsController],
  providers: [
    {
      provide: CONFIG_RESULTATS,
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => configService.getOrThrow<ConfigResultats>('resultats'),
    },
    ParametresCalculService,
    ResultatsAnnuelsService,
  ],
  exports: [ResultatsAnnuelsService, ParametresCalculService],
})
export class ResultatsAnnuelsModule {}
