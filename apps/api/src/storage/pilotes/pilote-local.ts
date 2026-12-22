import { createReadStream } from 'node:fs';
import { mkdir, open, stat, unlink } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';
import type { NomPiloteStockage } from '../storage.config';
import {
  type AccesContenu,
  ContenuIntrouvableError,
  type PiloteStockage,
  verifierCle,
} from './pilote-stockage';

function codeErreur(erreur: unknown): string | undefined {
  return (erreur as NodeJS.ErrnoException | undefined)?.code;
}

/**
 * Pilote « disque local » : un fichier par clé sous STORAGE_LOCAL_DIR.
 *
 * Ce répertoire doit être couvert par la procédure de sauvegarde
 * (`.claude/agent-devops.md`, REGLES_IMPLEMENTATION § 4.4).
 */
export class PiloteLocal implements PiloteStockage {
  readonly nom: NomPiloteStockage = 'local';
  private readonly racine: string;

  constructor(repertoire: string) {
    this.racine = resolve(repertoire);
  }

  /**
   * Chemin absolu d'une clé. Double contrôle : forme de la clé, puis
   * confinement du chemin résolu sous la racine.
   */
  private chemin(cle: string): string {
    verifierCle(cle);
    const chemin = resolve(this.racine, ...cle.split('/'));
    if (!chemin.startsWith(this.racine + sep)) {
      throw new Error('Clé de stockage hors du répertoire de stockage');
    }
    return chemin;
  }

  /**
   * Création exclusive (`wx` : échec si la clé existe déjà, jamais
   * d'écrasement), écriture puis synchronisation sur disque avant de rendre
   * la main : la ligne en base n'est créée qu'après, elle ne peut donc pas
   * désigner un contenu resté en cache lors d'une coupure de courant. En cas
   * d'échec, le fichier partiel est supprimé. Droits 0600 : contenu lisible
   * par le seul compte du service.
   */
  async ecrire(cle: string, contenu: Buffer): Promise<void> {
    const chemin = this.chemin(cle);
    await mkdir(dirname(chemin), { recursive: true, mode: 0o700 });

    const descripteur = await open(chemin, 'wx', 0o600);
    try {
      await descripteur.writeFile(contenu);
      await descripteur.sync();
    } catch (erreur) {
      await descripteur.close().catch(() => undefined);
      await unlink(chemin).catch(() => undefined);
      throw erreur;
    }
    await descripteur.close();
  }

  async supprimer(cle: string): Promise<void> {
    try {
      await unlink(this.chemin(cle));
    } catch (erreur) {
      if (codeErreur(erreur) !== 'ENOENT') throw erreur;
    }
  }

  async ouvrir(cle: string): Promise<AccesContenu> {
    const chemin = this.chemin(cle);
    try {
      const infos = await stat(chemin);
      if (!infos.isFile()) throw new ContenuIntrouvableError(cle);
    } catch (erreur) {
      if (erreur instanceof ContenuIntrouvableError || codeErreur(erreur) === 'ENOENT') {
        throw new ContenuIntrouvableError(cle);
      }
      throw erreur;
    }
    return { mode: 'flux', flux: createReadStream(chemin) };
  }
}
