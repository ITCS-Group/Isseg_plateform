import { ArgumentsHost, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AllExceptionsFilter } from '../../common/filters/all-exceptions.filter';
import { lireConfigPrisma } from './prisma.config';
import { PrismaService } from './prisma.service';

/**
 * Réglages réellement appliqués par PostgreSQL, et erreurs réelles de Prisma :
 * leur forme dépend de la version de Prisma (P1.2).
 */
describe('PrismaService sur PostgreSQL (P1.2)', () => {
  const avertir = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
  let prisma: PrismaService;

  beforeAll(async () => {
    const reglages = lireConfigPrisma({
      DATABASE_DELAI_REQUETE_MS: '1500',
      DATABASE_REQUETE_LENTE_MS: '200',
      DATABASE_POOL_CONNEXIONS: '4',
    });
    prisma = new PrismaService(
      new ConfigService({ database: { url: process.env.TEST_DATABASE_URL }, prisma: reglages }),
    );
    await prisma.$connect();
    // Ouvre les connexions du pool avant les essais de concurrence.
    await Promise.all(Array.from({ length: 4 }, () => prisma.$queryRaw`SELECT 1 FROM pg_sleep(0.05)`));
  });
  beforeEach(() => avertir.mockClear());
  afterAll(async () => {
    await prisma.$disconnect();
    jest.restoreAllMocks();
  });

  function statut(erreur: unknown): number {
    const response = { status: jest.fn().mockReturnThis(), json: jest.fn(), setHeader: jest.fn() };
    new AllExceptionsFilter().catch(erreur, {
      switchToHttp: () => ({ getResponse: () => response, getRequest: () => ({ url: '/', method: 'POST' }) }),
    } as unknown as ArgumentsHost);
    return response.status.mock.calls[0][0];
  }

  it('délais SQL appliqués à la session', async () => {
    const [ligne] = await prisma.$queryRaw<{ requete: string; inactive: string }[]>`
      SELECT current_setting('statement_timeout') AS requete,
             current_setting('idle_in_transaction_session_timeout') AS inactive`;
    expect(ligne).toEqual({ requete: '1500ms', inactive: '1min' });
  });

  it('requête lente journalisée sans la valeur de ses paramètres', async () => {
    await prisma.$queryRaw`SELECT ${'donnee-personnelle'}::text FROM pg_sleep(0.3)`;
    await new Promise((resolve) => setTimeout(resolve, 100));
    const journal = avertir.mock.calls.map(([message]) => String(message)).join('\n');
    expect(journal).toMatch(/Requête SQL lente \(\d+ ms\) : SELECT \$1::text FROM pg_sleep/);
    expect(journal).not.toContain('donnee-personnelle');
  });

  it('délai SQL dépassé : 503', async () => {
    const erreur = await prisma.$queryRaw`SELECT 1 FROM pg_sleep(5)`.catch((e: unknown) => e);
    expect(statut(erreur)).toBe(503);
  });

  it('interblocage : une transaction aboutit, l’autre reçoit 503', async () => {
    const roles = await Promise.all(
      ['A', 'B'].map((n) => prisma.role.create({ data: { nomRole: `INTERBLOCAGE_${n}` } })),
    );
    try {
      let arrives = 0;
      let ouvrir: () => void = () => undefined;
      const rendezVous = new Promise<void>((resolve) => (ouvrir = resolve));
      const croiser = (premier: string, second: string) =>
        prisma.$transaction(async (tx) => {
          await tx.role.update({ where: { id: premier }, data: { updatedAt: new Date() } });
          if (++arrives === 2) ouvrir();
          await rendezVous;
          await tx.role.update({ where: { id: second }, data: { updatedAt: new Date() } });
        });
      const issues = await Promise.allSettled([
        croiser(roles[0].id, roles[1].id),
        croiser(roles[1].id, roles[0].id),
      ]);
      const echecs = issues.filter((i): i is PromiseRejectedResult => i.status === 'rejected');
      expect(echecs).toHaveLength(1);
      expect(statut(echecs[0].reason)).toBe(503);
    } finally {
      await prisma.role.deleteMany({ where: { id: { in: roles.map((r) => r.id) } } });
    }
  });
});
