import { PrismaClient } from '@prisma/client';
import { migrationsEnAttente } from './migrations-en-attente';

describe('migrationsEnAttente (PostgreSQL)', () => {
  const prisma = new PrismaClient({ datasourceUrl: process.env.TEST_DATABASE_URL });
  afterAll(() => prisma.$disconnect());

  it('ne signale rien sur une base entièrement migrée', async () => {
    await expect(migrationsEnAttente(prisma)).resolves.toEqual([]);
  });
});
