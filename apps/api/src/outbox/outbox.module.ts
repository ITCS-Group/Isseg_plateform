import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OutboxAdminService } from './outbox-admin.service';
import { OutboxRelaisService } from './outbox-relais.service';
import { CONFIG_OUTBOX, CONFIG_REDIS, type ConfigOutbox, type ConfigRedis } from './outbox.config';
import { OutboxController } from './outbox.controller';
import { REGISTRE_OUTBOX, registreOutboxParDefaut } from './outbox.evenements';
import { OutboxService } from './outbox.service';
import { PUBLICATEUR_FILES, PublicateurBullMQ } from './publicateur-files';
import { SuiviEnvoisService } from './suivi-envois.service';

/**
 * Module transverse — Outbox (chantier B-05a).
 *
 * Global, comme `AuditModule` : tout module métier peut injecter
 * `OutboxService` pour écrire un événement dans sa transaction, sans import.
 * Le relais (`OutboxRelaisService`) ne démarre que si
 * `OUTBOX_RELAIS_ACTIF=true` ; sinon aucune connexion Redis n'est ouverte.
 */
@Global()
@Module({
  controllers: [OutboxController],
  providers: [
    {
      provide: CONFIG_OUTBOX,
      inject: [ConfigService],
      useFactory: (configService: ConfigService) =>
        configService.getOrThrow<ConfigOutbox>('outbox'),
    },
    {
      provide: CONFIG_REDIS,
      inject: [ConfigService],
      useFactory: (configService: ConfigService) =>
        configService.getOrThrow<ConfigRedis>('redis'),
    },
    { provide: REGISTRE_OUTBOX, useValue: registreOutboxParDefaut },
    {
      provide: PUBLICATEUR_FILES,
      inject: [CONFIG_REDIS],
      useFactory: (configRedis: ConfigRedis) => new PublicateurBullMQ(configRedis),
    },
    OutboxService,
    OutboxAdminService,
    OutboxRelaisService,
    SuiviEnvoisService,
  ],
  exports: [OutboxService, SuiviEnvoisService],
})
export class OutboxModule {}
