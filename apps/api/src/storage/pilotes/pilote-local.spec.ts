import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Readable } from 'node:stream';
import { PiloteLocal } from './pilote-local';
import { ContenuIntrouvableError } from './pilote-stockage';

const CLE = '2026/12/0f8fad5b-d9cb-469f-a165-70867728950e.pdf';
const CONTENU = Buffer.from('%PDF-1.7 contenu de test');

async function lireFlux(flux: Readable): Promise<Buffer> {
  const morceaux: Buffer[] = [];
  for await (const morceau of flux) morceaux.push(morceau as Buffer);
  return Buffer.concat(morceaux);
}

describe('PiloteLocal', () => {
  let racine: string;
  let pilote: PiloteLocal;

  beforeEach(async () => {
    racine = await mkdtemp(join(tmpdir(), 'isseg-stockage-'));
    pilote = new PiloteLocal(racine);
  });

  afterEach(async () => {
    await rm(racine, { recursive: true, force: true });
  });

  it('écrit sous la clé, sans autre fichier, puis relit le contenu', async () => {
    await pilote.ecrire(CLE, CONTENU);

    expect(await readFile(join(racine, '2026', '12', CLE.split('/')[2]))).toEqual(CONTENU);
    expect(await readdir(join(racine, '2026', '12'))).toEqual([CLE.split('/')[2]]);

    const acces = await pilote.ouvrir(CLE);
    expect(acces.mode).toBe('flux');
    if (acces.mode !== 'flux') throw new Error('flux attendu');
    expect(await lireFlux(acces.flux)).toEqual(CONTENU);
  });

  it('refuse d’écraser une clé existante', async () => {
    await pilote.ecrire(CLE, CONTENU);
    await expect(pilote.ecrire(CLE, Buffer.from('autre'))).rejects.toThrow();
    expect(await readFile(join(racine, '2026', '12', CLE.split('/')[2]))).toEqual(CONTENU);
  });

  it.each([
    '../../etc/passwd',
    '2026/12/../../../secret.pdf',
    '/etc/passwd',
    'C:\\Windows\\win.ini',
    '2026/12/pas-un-uuid.pdf',
    '2026/12/0f8fad5b-d9cb-469f-a165-70867728950e.pdf/..',
  ])('refuse la clé %p (aucune traversée de chemin)', async (cle) => {
    await expect(pilote.ecrire(cle, CONTENU)).rejects.toThrow('Clé de stockage invalide');
    await expect(pilote.ouvrir(cle)).rejects.toThrow('Clé de stockage invalide');
    await expect(pilote.supprimer(cle)).rejects.toThrow('Clé de stockage invalide');
  });

  it('signale un contenu absent par ContenuIntrouvableError', async () => {
    await expect(pilote.ouvrir(CLE)).rejects.toBeInstanceOf(ContenuIntrouvableError);
  });

  it('supprime un contenu, sans erreur s’il est déjà absent', async () => {
    await pilote.ecrire(CLE, CONTENU);
    await pilote.supprimer(CLE);
    await expect(pilote.ouvrir(CLE)).rejects.toBeInstanceOf(ContenuIntrouvableError);
    await expect(pilote.supprimer(CLE)).resolves.toBeUndefined();
  });
});
