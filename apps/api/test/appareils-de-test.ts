import type { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { AppareilsConnusService } from '../src/limitation/appareils-connus.service';
import { lireConfigLimitation } from '../src/limitation/limitation.config';
import { StockageMemoire } from '../src/limitation/limitation.stockage';

/** Service réel des appareils connus, réglages par défaut et compteurs en mémoire. */
export function appareilsDeTest(config: Pick<ConfigService, 'get'>): AppareilsConnusService {
  const limitation = lireConfigLimitation({});
  const complete = { getOrThrow: (cle: string) => (cle === 'limitation' ? limitation : config.get(cle)) };
  return new AppareilsConnusService(new StockageMemoire(), new JwtService({}), complete as never);
}
