import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { cleCompteur } from './cle-compteur';
import { adresseComptee } from './limitation-requetes.guard';
import type { ConfigLimitation } from './limitation.config';
import { STOCKAGE_COMPTEURS, type StockageCompteurs } from './limitation.stockage';

/**
 * Compteur des connexions échouées par IP. Seuls les échecs comptent : une
 * classe entière peut se connecter depuis la même adresse, tandis qu'une
 * recherche de mots de passe sur de nombreux comptes est arrêtée.
 */
@Injectable()
export class EchecsConnexionService {
  constructor(
    @Inject(STOCKAGE_COMPTEURS) private readonly stockage: StockageCompteurs,
    private readonly config: ConfigService,
  ) {}

  async signaler(ip: string | undefined): Promise<void> {
    const { quotas } = this.config.getOrThrow<ConfigLimitation>('limitation');
    await this.stockage.increment(
      cleCompteur('connexionEchecsIp', adresseComptee(ip)),
      quotas.connexionEchecsIp.fenetreMs,
    );
  }
}
