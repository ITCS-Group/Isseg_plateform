import { Logger, type OnApplicationShutdown } from '@nestjs/common';
import type { ThrottlerStorage } from '@nestjs/throttler';
import type Redis from 'ioredis';

/** État d'un compteur : total dans la fenêtre, secondes avant remise à zéro. */
export interface EtatCompteur {
  totalHits: number;
  timeToExpire: number;
}

/** Compteurs à fenêtre fixe, ouverte par la première requête. */
export interface StockageCompteurs extends ThrottlerStorage {
  increment(cle: string, fenetreMs: number): Promise<EtatCompteur>;
  /** Lit un compteur sans le modifier. */
  lire(cle: string): Promise<EtatCompteur>;
}

export const STOCKAGE_COMPTEURS = Symbol('STOCKAGE_COMPTEURS');

const PREFIXE = 'isseg:limite:';
/** Attente maximale de Redis : la limitation précède chaque requête. */
const DELAI_REDIS_MS = 1_000;
/** Après un échec, Redis n'est pas sollicité pendant ce délai. */
const PAUSE_APRES_ECHEC_MS = 5_000;
const INTERVALLE_PURGE_MS = 60_000;

/**
 * Rejette si Redis ne répond pas à temps. Sous forte charge, le minuteur peut
 * se déclencher en retard alors que la réponse attend déjà dans la socket :
 * `setImmediate` laisse Node la lire avant de conclure à une coupure.
 */
function avecDelai<T>(promesse: Promise<T>): Promise<T> {
  return new Promise<T>((resoudre, rejeter) => {
    const minuterie = setTimeout(
      () => setImmediate(() => rejeter(new Error(`aucune réponse en ${DELAI_REDIS_MS} ms`))),
      DELAI_REDIS_MS,
    );
    promesse.then(resoudre, rejeter).finally(() => clearTimeout(minuterie));
  });
}

const enSecondes = (ms: number): number => Math.max(0, Math.ceil(ms / 1000));

/** Compteurs propres au processus (développement, repli si Redis est coupé). */
export class StockageMemoire implements StockageCompteurs {
  private readonly compteurs = new Map<string, { total: number; expireA: number }>();
  private prochainePurge = 0;

  async increment(cle: string, fenetreMs: number): Promise<EtatCompteur> {
    const maintenant = Date.now();
    this.purger(maintenant);
    let compteur = this.compteurs.get(cle);
    if (!compteur || compteur.expireA <= maintenant) {
      compteur = { total: 0, expireA: maintenant + fenetreMs };
      this.compteurs.set(cle, compteur);
    }
    compteur.total += 1;
    return { totalHits: compteur.total, timeToExpire: enSecondes(compteur.expireA - maintenant) };
  }

  async lire(cle: string): Promise<EtatCompteur> {
    const maintenant = Date.now();
    const compteur = this.compteurs.get(cle);
    return compteur && compteur.expireA > maintenant
      ? { totalHits: compteur.total, timeToExpire: enSecondes(compteur.expireA - maintenant) }
      : { totalHits: 0, timeToExpire: 0 };
  }

  private purger(maintenant: number): void {
    if (maintenant < this.prochainePurge) return;
    this.prochainePurge = maintenant + INTERVALLE_PURGE_MS;
    for (const [cle, { expireA }] of this.compteurs) {
      if (expireA <= maintenant) this.compteurs.delete(cle);
    }
  }
}

/**
 * Compteurs partagés entre les instances de l'API.
 *
 * Redis indisponible ou lent : les mêmes quotas s'appliquent avec des
 * compteurs propres à l'instance, et le passage en repli est journalisé. La
 * limitation n'est donc jamais désactivée ; pendant la coupure, elle est
 * seulement comptée par instance.
 */
export class StockageRedis implements StockageCompteurs, OnApplicationShutdown {
  private readonly logger = new Logger('LimitationRequetes');
  private readonly repli = new StockageMemoire();
  private enRepli = false;
  private repriseA = 0;
  /** Cause de la coupure, plus utile que l'échec de la commande qui en découle. */
  private erreurConnexion: string | null = null;

  constructor(private readonly redis: Pick<Redis, 'multi' | 'disconnect' | 'on'>) {
    // Sans écouteur, ioredis écrirait chaque échec de reconnexion sur la console.
    redis.on('error', (erreur: Error) => (this.erreurConnexion = erreur.message));
    redis.on('ready', () => (this.erreurConnexion = null));
  }

  increment(cle: string, fenetreMs: number): Promise<EtatCompteur> {
    return this.avecRepli(
      async () => {
        // SET NX PX pose l'expiration à la création ; INCR la conserve. En
        // MULTI : aucun compteur ne peut rester sans expiration.
        const [, total, reste] = await this.executer(
          this.redis
            .multi()
            .set(PREFIXE + cle, 0, 'PX', fenetreMs, 'NX')
            .incr(PREFIXE + cle)
            .pttl(PREFIXE + cle),
        );
        return { totalHits: Number(total), timeToExpire: enSecondes(Number(reste)) };
      },
      () => this.repli.increment(cle, fenetreMs),
    );
  }

  lire(cle: string): Promise<EtatCompteur> {
    return this.avecRepli(
      async () => {
        const [total, reste] = await this.executer(
          this.redis
            .multi()
            .get(PREFIXE + cle)
            .pttl(PREFIXE + cle),
        );
        return { totalHits: Number(total ?? 0), timeToExpire: enSecondes(Number(reste)) };
      },
      () => this.repli.lire(cle),
    );
  }

  onApplicationShutdown(): void {
    this.redis.disconnect();
  }

  private async executer(lot: ReturnType<Redis['multi']>): Promise<unknown[]> {
    const reponses = await avecDelai(lot.exec());
    if (!reponses) throw new Error('transaction Redis abandonnée');
    return reponses.map(([erreur, valeur]) => {
      if (erreur) throw erreur;
      return valeur;
    });
  }

  private async avecRepli(
    operation: () => Promise<EtatCompteur>,
    repli: () => Promise<EtatCompteur>,
  ): Promise<EtatCompteur> {
    if (Date.now() < this.repriseA) return repli();
    try {
      const etat = await operation();
      this.repriseA = 0;
      if (this.enRepli) {
        this.enRepli = false;
        this.logger.log('Redis de nouveau joignable : compteurs partagés entre instances');
      }
      return etat;
    } catch (erreur) {
      this.repriseA = Date.now() + PAUSE_APRES_ECHEC_MS;
      if (!this.enRepli) {
        this.enRepli = true;
        this.logger.warn(
          `Redis injoignable (${this.erreurConnexion ?? (erreur as Error).message}) : limitation maintenue avec des ` +
            'compteurs propres à cette instance',
        );
      }
      return repli();
    }
  }
}
