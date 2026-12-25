import { Logger } from '@nestjs/common';
import { StockageMemoire, StockageRedis } from './limitation.stockage';

describe('Compteurs de la limitation des requêtes (P0.2)', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  describe('StockageMemoire', () => {
    it('compte par clé et repart de zéro à la fin de la fenêtre', async () => {
      const stockage = new StockageMemoire();
      await stockage.increment('a', 60_000);
      expect(await stockage.increment('a', 60_000)).toEqual({ totalHits: 2, timeToExpire: 60 });
      expect((await stockage.increment('b', 60_000)).totalHits).toBe(1);

      jest.advanceTimersByTime(60_000);
      expect(await stockage.lire('a')).toEqual({ totalHits: 0, timeToExpire: 0 });
      expect((await stockage.increment('a', 60_000)).totalHits).toBe(1);
    });

    it('oublie les compteurs expirés', async () => {
      const stockage = new StockageMemoire();
      for (let i = 0; i < 100; i++) await stockage.increment(`k${i}`, 1_000);
      jest.advanceTimersByTime(61_000);
      await stockage.increment('nouveau', 1_000);
      expect((stockage as unknown as { compteurs: Map<string, unknown> }).compteurs.size).toBe(1);
    });
  });

  describe('StockageRedis', () => {
    function setup() {
      const exec = jest.fn();
      const lot = { set: jest.fn(), incr: jest.fn(), pttl: jest.fn(), get: jest.fn(), exec };
      for (const commande of [lot.set, lot.incr, lot.pttl, lot.get]) commande.mockReturnValue(lot);
      const redis = { multi: jest.fn(() => lot), disconnect: jest.fn(), on: jest.fn() };
      const avertir = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
      const informer = jest.spyOn(Logger.prototype, 'log').mockImplementation();
      return { stockage: new StockageRedis(redis as never), redis, lot, exec, avertir, informer };
    }

    it('compte dans Redis, avec une expiration posée à la création', async () => {
      const { stockage, lot, exec } = setup();
      exec.mockResolvedValue([[null, null], [null, 7], [null, 1_500]]);
      expect(await stockage.increment('cle', 60_000)).toEqual({ totalHits: 7, timeToExpire: 2 });
      expect(lot.set).toHaveBeenCalledWith('isseg:limite:cle', 0, 'PX', 60_000, 'NX');
    });

    it('lit un compteur absent comme nul', async () => {
      const { stockage, exec } = setup();
      exec.mockResolvedValue([[null, null], [null, -2]]);
      expect(await stockage.lire('cle')).toEqual({ totalHits: 0, timeToExpire: 0 });
    });

    it('Redis coupé : la limitation continue en mémoire, puis revient à Redis', async () => {
      const { stockage, redis, exec, avertir, informer } = setup();
      exec.mockRejectedValue(new Error('connexion refusée'));
      expect((await stockage.increment('cle', 60_000)).totalHits).toBe(1);
      expect((await stockage.increment('cle', 60_000)).totalHits).toBe(2);
      expect((await stockage.lire('cle')).totalHits).toBe(2);
      // Pause après l'échec : une seule tentative, un seul avertissement.
      expect(redis.multi).toHaveBeenCalledTimes(1);
      expect(avertir).toHaveBeenCalledTimes(1);

      jest.advanceTimersByTime(5_000);
      expect((await stockage.increment('cle', 60_000)).totalHits).toBe(3);
      expect(avertir).toHaveBeenCalledTimes(1);

      jest.advanceTimersByTime(5_000);
      exec.mockResolvedValue([[null, null], [null, 1], [null, 60_000]]);
      expect((await stockage.increment('cle', 60_000)).totalHits).toBe(1);
      expect(informer).toHaveBeenCalledTimes(1);
    });

    it('Redis muet : repli après une seconde', async () => {
      const { stockage, exec } = setup();
      exec.mockReturnValue(new Promise(() => undefined));
      const attente = stockage.increment('cle', 60_000);
      await jest.advanceTimersByTimeAsync(1_001);
      expect((await attente).totalHits).toBe(1);
    });

    it('erreur d’une commande (mémoire pleine) : repli', async () => {
      const { stockage, exec } = setup();
      exec.mockResolvedValue([[new Error('OOM'), null], [null, 1], [null, 1]]);
      expect((await stockage.increment('cle', 60_000)).totalHits).toBe(1);
    });
  });
});
