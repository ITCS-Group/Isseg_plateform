import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CircuitsModule } from '../circuits/circuits.module';
import { MarchesModule } from '../finance/marches/marches.module';
import { RecettesModule } from '../finance/recettes/recettes.module';
import { CONFIG_ALERTES_AUTOMATIQUES, type ConfigAlertesAutomatiques } from './alertes-automatiques.config';
import { AlertesAutomatiquesService } from './alertes-automatiques.service';

/** Passage automatique des alertes de marchés (F-06), de subventions (F-05) et de circuits (C-04). */
@Module({
  imports: [MarchesModule, RecettesModule, CircuitsModule],
  providers: [
    AlertesAutomatiquesService,
    {
      provide: CONFIG_ALERTES_AUTOMATIQUES,
      inject: [ConfigService],
      useFactory: (config: ConfigService): ConfigAlertesAutomatiques =>
        config.getOrThrow<ConfigAlertesAutomatiques>('alertesAutomatiques'),
    },
  ],
})
export class AlertesAutomatiquesModule {}
