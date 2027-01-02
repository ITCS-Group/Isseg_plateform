import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DOSSIER_MIGRATIONS, migrationsEnAttente } from './migrations-en-attente';

describe('migrationsEnAttente', () => {
  let dossier: string;
  const base = (...noms: string[]) =>
    ({ $queryRaw: jest.fn().mockResolvedValue(noms.map((migration_name) => ({ migration_name }))) }) as never;

  beforeEach(() => {
    dossier = mkdtempSync(join(tmpdir(), 'migrations-'));
    mkdirSync(join(dossier, '20270102_b'));
    mkdirSync(join(dossier, '20270101_a'));
    writeFileSync(join(dossier, 'migration_lock.toml'), '');
  });
  afterEach(() => rmSync(dossier, { recursive: true }));

  it('ne signale rien quand la base est à jour ou plus récente que le code', async () => {
    await expect(migrationsEnAttente(base('20270101_a', '20270102_b'), dossier)).resolves.toEqual([]);
    await expect(migrationsEnAttente(base('20270101_a', '20270102_b', '20270103_c'), dossier)).resolves.toEqual([]);
  });

  it('liste les migrations absentes de la base, sans le fichier de verrou', async () => {
    await expect(migrationsEnAttente(base('20270101_a'), dossier)).resolves.toEqual(['20270102_b']);
    await expect(migrationsEnAttente(base(), dossier)).resolves.toEqual(['20270101_a', '20270102_b']);
  });

  it('trouve les migrations du dépôt à leur emplacement par défaut', async () => {
    expect(DOSSIER_MIGRATIONS).toMatch(/prisma.migrations$/);
    expect((await migrationsEnAttente(base())).length).toBeGreaterThan(0);
  });
});
