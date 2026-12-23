import { PassThrough, Readable } from 'node:stream';
import { ServiceUnavailableException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import type { Response } from 'express';
import type { AuthenticatedUser } from '../auth/interfaces/auth.interfaces';
import { DepotFichierDto } from './dto/depot-fichier.dto';
import { FichiersController } from './fichiers.controller';
import { PiloteLocal } from './pilotes/pilote-local';
import { PiloteS3 } from './pilotes/pilote-s3';
import { PiloteSupabase } from './pilotes/pilote-supabase';
import { lireConfigStockage } from './storage.config';
import { creerPilotesDisponibles, journaliserEtatStockage } from './storage.module';
import type { StorageService } from './storage.service';

const UTILISATEUR: AuthenticatedUser = {
  id: 'user-1',
  email: 'u@isseg.local',
  nom: 'N',
  prenom: 'P',
  estActif: true,
  roles: [],
  permissions: [],
};

const FICHIER = {
  id: '6f1c1d2e-3b4a-4c5d-8e9f-0a1b2c3d4e5f',
  nomOriginal: 'relevé.pdf',
  typeMime: 'application/pdf',
  taille: 8,
  sha256: 'a'.repeat(64),
  entity: null,
  entityId: null,
  deposeParId: 'user-1',
  createdAt: new Date('2026-12-22T10:00:00Z'),
};

/** Réponse Express minimale : un flux inscriptible qui retient les en-têtes. */
function fausseReponse() {
  const corps: Buffer[] = [];
  const res = new PassThrough();
  res.on('data', (morceau: Buffer) => corps.push(morceau));
  const entetes: Record<string, string> = {};
  const espion = Object.assign(res, {
    setHeader: jest.fn((nom: string, valeur: string) => {
      entetes[nom.toLowerCase()] = valeur;
    }),
    attachment: jest.fn((nom: string) => {
      entetes['content-disposition'] = `attachment; filename="${nom}"`;
    }),
    status: jest.fn(),
    redirect: jest.fn(),
  });
  return { res: espion, entetes, corps };
}

describe('FichiersController', () => {
  let service: { ouvrirContenu: jest.Mock; deposer: jest.Mock; trouver: jest.Mock };
  let controleur: FichiersController;

  beforeEach(() => {
    service = { ouvrirContenu: jest.fn(), deposer: jest.fn(), trouver: jest.fn() };
    controleur = new FichiersController(service as unknown as StorageService);
  });

  it('redirige vers l’URL signée (pilote supabase), sans mise en cache', async () => {
    service.ouvrirContenu.mockResolvedValue({
      fichier: FICHIER,
      acces: { mode: 'redirection', url: 'https://projet.supabase.co/storage/v1/object/sign/x' },
    });
    const { res, entetes } = fausseReponse();

    await controleur.contenu(FICHIER.id, UTILISATEUR, res as unknown as Response);

    expect(res.redirect).toHaveBeenCalledWith(302, 'https://projet.supabase.co/storage/v1/object/sign/x');
    expect(entetes['cache-control']).toBe('private, no-store');
  });

  it('transmet le flux (pilote local) avec le type confirmé et le nom de téléchargement', async () => {
    service.ouvrirContenu.mockResolvedValue({
      fichier: FICHIER,
      acces: { mode: 'flux', flux: Readable.from([Buffer.from('%PDF-1.7')]) },
    });
    const { res, entetes, corps } = fausseReponse();

    await controleur.contenu(FICHIER.id, UTILISATEUR, res as unknown as Response);

    expect(res.attachment).toHaveBeenCalledWith('relevé.pdf');
    expect(entetes['content-type']).toBe('application/pdf');
    expect(entetes['content-length']).toBe('8');
    expect(entetes['cache-control']).toBe('private, no-store');
    expect(Buffer.concat(corps).toString()).toBe('%PDF-1.7');
    expect(res.redirect).not.toHaveBeenCalled();
  });

  it('laisse passer le 503 du service sans rien envoyer', async () => {
    service.ouvrirContenu.mockRejectedValue(
      new ServiceUnavailableException('Stockage de fichiers non configuré pour ce fichier'),
    );
    const { res } = fausseReponse();

    await expect(
      controleur.contenu(FICHIER.id, UTILISATEUR, res as unknown as Response),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(res.setHeader).not.toHaveBeenCalled();
    expect(res.redirect).not.toHaveBeenCalled();
  });
});

const SUPABASE = {
  SUPABASE_URL: 'https://projet.supabase.co',
  SUPABASE_STORAGE_BUCKET: 'b',
  SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_cle-supabase-confidentielle',
};
const S3 = {
  S3_BUCKET: 'b',
  S3_REGION: 'eu-west-3',
  S3_ACCESS_KEY_ID: 'AKIAIDENTIFIANTTEST',
  S3_SECRET_ACCESS_KEY: 'secret-s3-confidentiel',
};

describe('creerPilotesDisponibles', () => {
  it('fournit toujours le pilote local, seul sans autre variable', () => {
    const pilotes = creerPilotesDisponibles(lireConfigStockage({}));
    expect([...pilotes.keys()]).toEqual(['local']);
    expect(pilotes.get('local')).toBeInstanceOf(PiloteLocal);
  });

  it('ajoute supabase et s3 dès que leurs variables sont valides, quel que soit STORAGE_DRIVER', () => {
    const pilotes = creerPilotesDisponibles(
      lireConfigStockage({ STORAGE_DRIVER: 'local', ...SUPABASE, ...S3 }),
    );
    expect([...pilotes.keys()]).toEqual(['local', 'supabase', 's3']);
    expect(pilotes.get('supabase')).toBeInstanceOf(PiloteSupabase);
    expect(pilotes.get('s3')).toBeInstanceOf(PiloteS3);
  });

  it('n’ajoute pas un pilote incomplet', () => {
    const pilotes = creerPilotesDisponibles(
      lireConfigStockage({ STORAGE_DRIVER: 'supabase', SUPABASE_URL: SUPABASE.SUPABASE_URL }),
    );
    expect(pilotes.has('supabase')).toBe(false);
  });
});

describe('journaliserEtatStockage', () => {
  function journal(env: Record<string, unknown>) {
    const logger = { log: jest.fn(), warn: jest.fn() };
    const config = lireConfigStockage(env);
    journaliserEtatStockage(config, creerPilotesDisponibles(config), logger);
    return {
      logger,
      texte: [...logger.log.mock.calls, ...logger.warn.mock.calls].flat().join('\n'),
    };
  }

  it('annonce le pilote de dépôt et les pilotes de lecture', () => {
    const { logger } = journal({ STORAGE_DRIVER: 's3', ...S3, ...SUPABASE });
    expect(logger.warn).not.toHaveBeenCalled();
    expect(logger.log).toHaveBeenCalledWith(
      'Stockage de fichiers : dépôts par le pilote s3 ; lecture possible pour : local, supabase, s3',
    );
  });

  it('avertit (sans bloquer) d’un pilote de dépôt non configuré et de chaque anomalie', () => {
    const { logger } = journal({
      NODE_ENV: 'production',
      STORAGE_DRIVER: 'supabase',
      SUPABASE_URL: 'https://projet.supabase.co',
      SUPABASE_STORAGE_BUCKET: 'b',
      SUPABASE_SERVICE_ROLE_KEY: 'sb_publishable_cle-publique-confidentielle',
    });
    expect(logger.log).not.toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalledWith(
      expect.stringMatching(/^Configuration du stockage : SUPABASE_SERVICE_ROLE_KEY : clé publique/),
    );
    expect(logger.warn).toHaveBeenLastCalledWith(
      expect.stringMatching(/^Stockage de fichiers non configuré : le pilote supabase .* 503/),
    );
  });

  it('ne journalise jamais une clé ni un identifiant', () => {
    const { texte } = journal({
      NODE_ENV: 'production',
      STORAGE_DRIVER: 'ftp',
      ...SUPABASE,
      SUPABASE_SERVICE_ROLE_KEY: 'sb_publishable_cle-publique-confidentielle',
      ...S3,
      S3_SECRET_ACCESS_KEY: 'CHANGE_ME_secret-s3-confidentiel',
    });
    expect(texte).toContain('Configuration du stockage');
    expect(texte).not.toContain('confidentiel');
    expect(texte).not.toContain('AKIA');
  });
});

describe('DepotFichierDto', () => {
  async function erreurs(corps: Record<string, unknown>): Promise<string[]> {
    const resultat = await validate(plainToInstance(DepotFichierDto, corps));
    return resultat.map((e) => e.property);
  }

  it('accepte un dépôt sans rattachement ou avec un rattachement valide', async () => {
    expect(await erreurs({})).toEqual([]);
    expect(await erreurs({ entity: 'DossierInscription', entityId: 'a1b2-c3_d4' })).toEqual([]);
  });

  it.each([
    [{ entity: 'dossier' }, 'entity'],
    [{ entity: 'Dossier/../x' }, 'entity'],
    [{ entityId: '../x' }, 'entityId'],
    [{ entityId: 'x'.repeat(65) }, 'entityId'],
  ])('refuse %p', async (corps, propriete) => {
    expect(await erreurs(corps)).toEqual([propriete]);
  });
});
