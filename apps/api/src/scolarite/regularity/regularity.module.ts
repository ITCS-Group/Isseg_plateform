import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { RegularityController } from './regularity.controller';
import { RegularityService } from './regularity.service';
import { CONFIG_REGULARITE, type ConfigRegularite } from './regularite.config';

/** Configuration de régularité (S-01b), lue dans `ConfigService`. */
export const FOURNISSEUR_CONFIG_REGULARITE = {
  provide: CONFIG_REGULARITE,
  inject: [ConfigService],
  useFactory: (config: ConfigService): ConfigRegularite => config.getOrThrow<ConfigRegularite>('regularite'),
};

@Module({
  controllers: [RegularityController],
  providers: [RegularityService, FOURNISSEUR_CONFIG_REGULARITE],
  exports: [RegularityService, FOURNISSEUR_CONFIG_REGULARITE],
})
export class RegularityModule {}
