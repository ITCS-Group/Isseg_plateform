import type { PrismaClient } from '@prisma/client';
import { createTestPrisma, truncateAll } from '../../test/prisma-test-client';
import { PurgeJetonsService, TAILLE_LOT } from './purge-jetons.service';

const JOUR_MS = 24 * 60 * 60 * 1000;
let prisma: PrismaClient;

beforeAll(() => {
  prisma = createTestPrisma(); // garde-fou : refuse si != isseg_test
});
beforeEach(() => truncateAll(prisma));
afterAll(() => prisma.$disconnect());

it('ne supprime que les jetons expirés depuis plus de 30 jours, ni événement ni audit', async () => {
  const user = await prisma.utilisateur.create({
    data: { nom: 'P', prenom: 'P', email: 'purge@isseg-test.local', motDePasseHash: 'x' },
  });
  const jeton = (tokenHash: string, jours: number, isRevoked = false) => ({
    tokenHash,
    isRevoked,
    utilisateurId: user.id,
    expiresAt: new Date(Date.now() + jours * JOUR_MS),
  });
  await prisma.refreshToken.createMany({
    data: [
      jeton('valide', 7),
      jeton('revoque-valide', 7, true),
      jeton('expire-hier', -1),
      jeton('expire-29', -29.9, true),
      ...Array.from({ length: TAILLE_LOT + 5 }, (_, i) => jeton(`ancien-${i}`, -31, i % 2 === 0)),
    ],
  });
  await prisma.outboxEvent.create({
    data: { aggregateId: 'a', eventType: 'T', payload: {}, status: 'PROCESSED', createdAt: new Date(0) },
  });
  await prisma.auditLog.create({ data: { action: 'LOGIN_SUCCESS', createdAt: new Date(0) } });

  const service = new PurgeJetonsService(prisma as never);
  await expect(service.purger()).resolves.toBe(TAILLE_LOT + 5);
  const restants = await prisma.refreshToken.findMany({ select: { tokenHash: true }, orderBy: { tokenHash: 'asc' } });
  expect(restants.map((r) => r.tokenHash)).toEqual(['expire-29', 'expire-hier', 'revoque-valide', 'valide']);
  expect(await prisma.outboxEvent.count()).toBe(1);
  expect(await prisma.auditLog.count()).toBe(1);
  await expect(service.purger()).resolves.toBe(0);
});
