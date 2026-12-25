import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { getOptionsToken, getStorageToken } from '@nestjs/throttler';
import Redis from 'ioredis';
import type { ConfigRedis } from '../outbox/outbox.config';
import { optionsConnexionRedis } from '../outbox/publicateur-files';
import { AppareilsConnusService } from './appareils-connus.service';
import { EchecsConnexionService } from './echecs-connexion.service';
import type { ConfigLimitation } from './limitation.config';
import {
  STOCKAGE_COMPTEURS,
  type StockageCompteurs,
  StockageMemoire,
  StockageRedis,
} from './limitation.stockage';

function creerStockage(config: ConfigService): StockageCompteurs {
  if (config.getOrThrow<ConfigLimitation>('limitation').stockage === 'memoire') {
    return new StockageMemoire();
  }
  return new StockageRedis(
    new Redis(optionsConnexionRedis(config.getOrThrow<ConfigRedis>('redis'))),
  );
}

/**
 * Limitation des requêtes (P0.2). Global : fournit au guard global et à
 * `AuthController` les mêmes compteurs.
 */
@Global()
@Module({
  imports: [JwtModule.register({})],
  providers: [
    { provide: STOCKAGE_COMPTEURS, inject: [ConfigService], useFactory: creerStockage },
    { provide: getStorageToken(), useExisting: STOCKAGE_COMPTEURS },
    // Les quotas sont choisis par requête dans LimitationRequetesGuard.
    { provide: getOptionsToken(), useValue: [] },
    AppareilsConnusService,
    EchecsConnexionService,
  ],
  exports: [JwtModule, AppareilsConnusService, EchecsConnexionService, getStorageToken(), getOptionsToken()],
})
export class LimitationModule {}
