import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MarchesModule } from '../marches/marches.module';
import { RecettesModule } from '../recettes/recettes.module';
import { CONFIG_ALERTES_FINANCE, type ConfigAlertesFinance } from './alertes-finance.config';
import { AlertesFinanceService } from './alertes-finance.service';

/** Passage automatique des alertes de marchés (F-06) et de subventions (F-05). */
@Module({
  imports: [MarchesModule, RecettesModule],
  providers: [
    AlertesFinanceService,
    {
      provide: CONFIG_ALERTES_FINANCE,
      inject: [ConfigService],
      useFactory: (config: ConfigService): ConfigAlertesFinance =>
        config.getOrThrow<ConfigAlertesFinance>('alertesFinance'),
    },
  ],
})
export class AlertesFinanceModule {}
