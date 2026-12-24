import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentsModule } from '../../documents/documents.module';
import { NotificationsModule } from '../../notifications/notifications.module';
import { CONFIG_LIQUIDATIONS, type ConfigLiquidations } from './liquidations.config';
import { LiquidationsController } from './liquidations.controller';
import { CreationLiquidationGuard, LectureLiquidationGuard, SuiviMandatGuard } from './liquidations.guards';
import { LiquidationsService } from './liquidations.service';

/** Liquidation des engagements pris en charge et suivi des mandats (chantier F-04). */
@Module({
  imports: [DocumentsModule, NotificationsModule],
  controllers: [LiquidationsController],
  providers: [
    LiquidationsService,
    CreationLiquidationGuard,
    SuiviMandatGuard,
    LectureLiquidationGuard,
    {
      provide: CONFIG_LIQUIDATIONS,
      inject: [ConfigService],
      useFactory: (config: ConfigService): ConfigLiquidations =>
        config.getOrThrow<ConfigLiquidations>('liquidations'),
    },
  ],
})
export class LiquidationsModule {}
