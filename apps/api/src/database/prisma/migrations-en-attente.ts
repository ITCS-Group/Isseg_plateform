import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { PrismaClient } from '@prisma/client';

/** `prisma/migrations` du paquet api, depuis `src/` comme depuis `dist/`. */
export const DOSSIER_MIGRATIONS = join(__dirname, '..', '..', '..', 'prisma', 'migrations');

/**
 * Migrations livrées avec ce code et absentes de la base (jamais appliquées,
 * interrompues ou annulées). Une base plus récente que le code n'est pas une
 * anomalie : c'est le cas normal d'une ancienne version qui redémarre.
 */
export async function migrationsEnAttente(
  prisma: Pick<PrismaClient, '$queryRaw'>,
  dossier = DOSSIER_MIGRATIONS,
): Promise<string[]> {
  const livrees = readdirSync(dossier, { withFileTypes: true })
    .filter((entree) => entree.isDirectory())
    .map((entree) => entree.name)
    .sort();
  const appliquees = await prisma.$queryRaw<Array<{ migration_name: string }>>`
    SELECT migration_name FROM _prisma_migrations
    WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL`;
  const noms = new Set(appliquees.map((ligne) => ligne.migration_name));
  return livrees.filter((nom) => !noms.has(nom));
}
