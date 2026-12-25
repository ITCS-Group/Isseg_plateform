import { Logger } from '@nestjs/common';
import { PurgeJetonsService, TAILLE_LOT } from './purge-jetons.service';

const JOUR_MS = 24 * 60 * 60 * 1000;

function creer(lots: number[]) {
  const refreshToken = {
    findMany: jest.fn(async () => Array.from({ length: lots.shift() ?? 0 }, (_, i) => ({ id: `t${i}` }))),
    deleteMany: jest.fn(async ({ where }: { where: { id: { in: string[] } } }) => ({ count: where.id.in.length })),
  };
  return { refreshToken, service: new PurgeJetonsService({ refreshToken } as never) };
}

describe('PurgeJetonsService', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.spyOn(Logger.prototype, 'log').mockImplementation();
    jest.spyOn(Logger.prototype, 'warn').mockImplementation();
  });
  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  it('supprime par lots jusqu’au dernier, incomplet', async () => {
    const { service, refreshToken } = creer([TAILLE_LOT, TAILLE_LOT, 3]);
    await expect(service.purger()).resolves.toBe(2 * TAILLE_LOT + 3);
    expect(refreshToken.deleteMany).toHaveBeenCalledTimes(3);
    const limite = new Date(Date.now() - 30 * JOUR_MS);
    for (const [{ where }] of refreshToken.deleteMany.mock.calls as never as [{ where: { expiresAt: unknown } }][]) {
      expect(where.expiresAt).toEqual({ lt: limite });
    }
  });

  it('passe dans les dix minutes du démarrage, puis chaque jour, même après un échec', async () => {
    const { service, refreshToken } = creer([]);
    refreshToken.findMany.mockRejectedValueOnce(new Error('base injoignable'));
    service.onApplicationBootstrap();
    expect(refreshToken.findMany).not.toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(10 * 60_000);
    expect(refreshToken.findMany).toHaveBeenCalledTimes(1);
    await jest.advanceTimersByTimeAsync(JOUR_MS);
    expect(refreshToken.findMany).toHaveBeenCalledTimes(2);
    service.onApplicationShutdown();
    await jest.advanceTimersByTimeAsync(3 * JOUR_MS);
    expect(refreshToken.findMany).toHaveBeenCalledTimes(2);
  });
});
