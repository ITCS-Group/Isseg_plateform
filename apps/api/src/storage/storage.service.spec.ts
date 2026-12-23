import { createHash } from 'node:crypto';
import { Readable } from 'node:stream';
import {
  BadRequestException,
  Logger,
  NotFoundException,
  PayloadTooLargeException,
  ServiceUnavailableException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import { AuditAction } from '@prisma/client';
import type { AuthenticatedUser } from '../auth/interfaces/auth.interfaces';
import { AuditService } from '../common/audit/audit.service';
import type { PrismaService } from '../database/prisma/prisma.service';
import {
  ContenuIntrouvableError,
  type PiloteStockage,
  type PilotesDisponibles,
} from './pilotes/pilote-stockage';
import { lireConfigStockage, type NomPiloteStockage } from './storage.config';
import { creerPilotesDisponibles } from './storage.module';
import {
  MESSAGE_DEPOT_NON_CONFIGURE,
  MESSAGE_LECTURE_NON_CONFIGUREE,
  StorageService,
} from './storage.service';
import type { FichierRecu } from './storage.types';

const PDF = Buffer.from('%PDF-1.7\nun relevé de notes\n', 'latin1');
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x01]);
const CLE_FORMAT =
  /^\d{4}\/\d{2}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(pdf|png|jpg)$/;

const ID_FICHIER = '6f1c1d2e-3b4a-4c5d-8e9f-0a1b2c3d4e5f';

function utilisateur(id: string, roles: string[] = []): AuthenticatedUser {
  return { id, email: `${id}@isseg.local`, nom: 'N', prenom: 'P', estActif: true, roles, permissions: [] };
}

const DEPOSANT = utilisateur('user-deposant', ['ETUDIANT']);
const TIERS = utilisateur('user-tiers', ['SCOLARITE']);
const ADMIN = utilisateur('user-admin', ['ADMIN']);

function recu(overrides: Partial<FichierRecu> = {}): FichierRecu {
  const buffer = overrides.buffer ?? PDF;
  return {
    originalname: 'relevé.pdf',
    mimetype: 'application/pdf',
    size: buffer.length,
    buffer,
    ...overrides,
  };
}

function ligne(overrides: Record<string, unknown> = {}) {
  return {
    id: ID_FICHIER,
    cle: '2026/12/0f8fad5b-d9cb-469f-a165-70867728950e.pdf',
    pilote: 'local',
    nomOriginal: 'relevé.pdf',
    typeMime: 'application/pdf',
    taille: PDF.length,
    sha256: createHash('sha256').update(PDF).digest('hex'),
    entity: null,
    entityId: null,
    deposeParId: DEPOSANT.id,
    createdAt: new Date('2026-12-22T10:00:00Z'),
    ...overrides,
  };
}

interface PrismaMock {
  fichierStocke: { create: jest.Mock; findUnique: jest.Mock };
  auditLog: { create: jest.Mock };
  $transaction: jest.Mock;
}

describe('StorageService', () => {
  let prisma: PrismaMock;
  let pilote: jest.Mocked<PiloteStockage>;
  let service: StorageService;

  function fauxPilote(nom: NomPiloteStockage): jest.Mocked<PiloteStockage> {
    return {
      nom,
      ecrire: jest.fn().mockResolvedValue(undefined),
      supprimer: jest.fn().mockResolvedValue(undefined),
      ouvrir: jest.fn().mockResolvedValue({ mode: 'flux', flux: Readable.from([PDF]) }),
    };
  }

  function creerService(
    env: Record<string, unknown> = {},
    pilotes: PilotesDisponibles = new Map([['local', pilote]]),
  ): StorageService {
    return new StorageService(
      prisma as unknown as PrismaService,
      new AuditService(),
      pilotes,
      lireConfigStockage(env),
    );
  }

  beforeEach(() => {
    prisma = {
      fichierStocke: {
        // Comme Prisma avec le `select` du service : la clé n'est pas renvoyée.
        create: jest.fn(({ data }: { data: Record<string, unknown> }) => {
          const { cle: _cle, pilote: _pilote, ...cree } = { ...ligne(), ...data, id: ID_FICHIER };
          return Promise.resolve(cree);
        }),
        findUnique: jest.fn().mockResolvedValue(ligne()),
      },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
      $transaction: jest.fn((callback: (tx: unknown) => unknown) => callback(prisma)),
    };
    pilote = fauxPilote('local');
    service = creerService();
  });

  function auditData(index = 0) {
    return prisma.auditLog.create.mock.calls[index][0].data;
  }

  // ── Dépôt ───────────────────────────────────────────────────────────────

  describe('deposer', () => {
    it('stocke le contenu sous une clé générée et calcule l’empreinte côté serveur', async () => {
      const resultat = await service.deposer(recu(), {}, DEPOSANT);

      const [cle, contenu, typeMime] = pilote.ecrire.mock.calls[0];
      expect(cle).toMatch(CLE_FORMAT);
      expect(cle.endsWith('.pdf')).toBe(true);
      expect(contenu).toBe(PDF);
      expect(typeMime).toBe('application/pdf');

      const data = prisma.fichierStocke.create.mock.calls[0][0].data;
      expect(data).toMatchObject({
        cle,
        pilote: 'local',
        nomOriginal: 'relevé.pdf',
        typeMime: 'application/pdf',
        taille: PDF.length,
        sha256: createHash('sha256').update(PDF).digest('hex'),
        deposeParId: DEPOSANT.id,
        entity: null,
        entityId: null,
      });
      expect(resultat).not.toHaveProperty('cle');
      expect(resultat).not.toHaveProperty('pilote');
    });

    it('ne laisse pas le client contrôler la clé (nom hostile, champs supplémentaires ignorés)', async () => {
      await service.deposer(
        recu({ originalname: '../../../etc/cron.d/x.pdf' }),
        { cle: '../../evil.pdf' } as never,
        DEPOSANT,
      );
      const cle = pilote.ecrire.mock.calls[0][0];
      expect(cle).toMatch(CLE_FORMAT);
      expect(cle).not.toContain('..');
      expect(prisma.fichierStocke.create.mock.calls[0][0].data.nomOriginal).toBe('x.pdf');
    });

    it('génère une clé différente à chaque dépôt, même contenu et même nom', async () => {
      await service.deposer(recu(), {}, DEPOSANT);
      await service.deposer(recu(), {}, DEPOSANT);
      expect(pilote.ecrire.mock.calls[0][0]).not.toBe(pilote.ecrire.mock.calls[1][0]);
    });

    it('retient l’extension du type confirmé, pas celle du nom déposé', async () => {
      await service.deposer(
        recu({ buffer: PNG, mimetype: 'image/png', originalname: 'photo.exe' }),
        {},
        DEPOSANT,
      );
      expect(pilote.ecrire.mock.calls[0][0].endsWith('.png')).toBe(true);
    });

    it('rattache le fichier à un objet métier', async () => {
      await service.deposer(recu(), { entity: 'DossierInscription', entityId: 'd-1' }, DEPOSANT);
      expect(prisma.fichierStocke.create.mock.calls[0][0].data).toMatchObject({
        entity: 'DossierInscription',
        entityId: 'd-1',
      });
    });

    it('journalise le dépôt (CREATE) dans la même transaction', async () => {
      await service.deposer(recu(), { entity: 'DossierInscription', entityId: 'd-1' }, DEPOSANT);

      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(auditData()).toMatchObject({
        action: AuditAction.CREATE,
        entity: 'FichierStocke',
        entityId: ID_FICHIER,
        utilisateurId: DEPOSANT.id,
        details: {
          nomOriginal: 'relevé.pdf',
          typeMime: 'application/pdf',
          sha256: createHash('sha256').update(PDF).digest('hex'),
          objetEntity: 'DossierInscription',
          objetEntityId: 'd-1',
          pilote: 'local',
        },
      });
    });

    it('supprime le contenu stocké si l’écriture en base échoue', async () => {
      prisma.fichierStocke.create.mockRejectedValue(new Error('base indisponible'));

      await expect(service.deposer(recu(), {}, DEPOSANT)).rejects.toThrow('base indisponible');
      expect(pilote.supprimer).toHaveBeenCalledWith(pilote.ecrire.mock.calls[0][0]);
    });

    it('supprime le contenu stocké si l’audit échoue (transaction annulée)', async () => {
      prisma.auditLog.create.mockRejectedValue(new Error('audit impossible'));

      await expect(service.deposer(recu(), {}, DEPOSANT)).rejects.toThrow('audit impossible');
      expect(pilote.supprimer).toHaveBeenCalledWith(pilote.ecrire.mock.calls[0][0]);
    });

    it('remonte l’erreur d’origine même si la suppression du contenu échoue aussi', async () => {
      const journal = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
      prisma.fichierStocke.create.mockRejectedValue(new Error('base indisponible'));
      pilote.supprimer.mockRejectedValue(new Error('disque plein'));

      await expect(service.deposer(recu(), {}, DEPOSANT)).rejects.toThrow('base indisponible');
      expect(journal).toHaveBeenCalledWith(expect.stringContaining('contenu orphelin'));
      journal.mockRestore();
    });

    it('n’écrit rien en base si le pilote échoue', async () => {
      pilote.ecrire.mockRejectedValue(new Error('stockage indisponible'));
      await expect(service.deposer(recu(), {}, DEPOSANT)).rejects.toThrow('stockage indisponible');
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('écrit avec le pilote de STORAGE_DRIVER et enregistre son nom', async () => {
      const s3 = fauxPilote('s3');
      service = creerService({ STORAGE_DRIVER: 's3' }, new Map([['local', pilote], ['s3', s3]]));

      await service.deposer(recu(), {}, DEPOSANT);

      expect(s3.ecrire).toHaveBeenCalledTimes(1);
      expect(pilote.ecrire).not.toHaveBeenCalled();
      expect(prisma.fichierStocke.create.mock.calls[0][0].data.pilote).toBe('s3');
      expect(auditData().details).toMatchObject({ pilote: 's3' });
    });

    it.each([['supabase'], ['s3']])(
      'répond 503 « non configuré » si le pilote %s choisi n’est pas configuré, sans repli local',
      async (nom) => {
        service = creerService(
          { STORAGE_DRIVER: nom },
          creerPilotesDisponibles(lireConfigStockage({ STORAGE_DRIVER: nom })),
        );

        const depot = service.deposer(recu(), {}, DEPOSANT);
        await expect(depot).rejects.toBeInstanceOf(ServiceUnavailableException);
        await expect(service.deposer(recu(), {}, DEPOSANT)).rejects.toThrow(
          MESSAGE_DEPOT_NON_CONFIGURE,
        );
        expect(MESSAGE_DEPOT_NON_CONFIGURE).toMatch(/^Stockage de fichiers non configuré/);
        expect(prisma.$transaction).not.toHaveBeenCalled();
      },
    );

    it('dépose en local quand STORAGE_DRIVER est inconnu (repli)', async () => {
      service = creerService({ STORAGE_DRIVER: 'ftp' });
      await service.deposer(recu(), {}, DEPOSANT);
      expect(pilote.ecrire).toHaveBeenCalledTimes(1);
      expect(prisma.fichierStocke.create.mock.calls[0][0].data.pilote).toBe('local');
    });

    // ── Refus ─────────────────────────────────────────────────────────────

    it('refuse une requête sans fichier', async () => {
      await expect(service.deposer(undefined, {}, DEPOSANT)).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it('refuse un fichier vide', async () => {
      await expect(
        service.deposer(recu({ buffer: Buffer.alloc(0) }), {}, DEPOSANT),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('refuse un fichier plus gros que STORAGE_MAX_BYTES', async () => {
      service = creerService({ STORAGE_MAX_BYTES: '16' });
      const gros = Buffer.concat([PDF, Buffer.alloc(16)]);
      await expect(service.deposer(recu({ buffer: gros }), {}, DEPOSANT)).rejects.toBeInstanceOf(
        PayloadTooLargeException,
      );
      expect(pilote.ecrire).not.toHaveBeenCalled();
    });

    it('accepte un fichier de exactement la taille maximale', async () => {
      service = creerService({ STORAGE_MAX_BYTES: String(PDF.length) });
      await expect(service.deposer(recu(), {}, DEPOSANT)).resolves.toBeDefined();
    });

    it('refuse un type non autorisé', async () => {
      await expect(
        service.deposer(recu({ mimetype: 'text/html', buffer: Buffer.from('<html>') }), {}, DEPOSANT),
      ).rejects.toBeInstanceOf(UnsupportedMediaTypeException);
      expect(pilote.ecrire).not.toHaveBeenCalled();
    });

    it('refuse un type reconnu mais retiré de STORAGE_TYPES_AUTORISES', async () => {
      service = creerService({ STORAGE_TYPES_AUTORISES: 'application/pdf' });
      await expect(
        service.deposer(recu({ mimetype: 'image/png', buffer: PNG }), {}, DEPOSANT),
      ).rejects.toBeInstanceOf(UnsupportedMediaTypeException);
    });

    it.each([
      ['un exécutable déclaré PDF', 'application/pdf', Buffer.from('MZ\x90\x00binaire', 'latin1')],
      ['un PNG déclaré PDF', 'application/pdf', PNG],
      ['un PDF déclaré JPEG', 'image/jpeg', PDF],
    ])('refuse %s (signature binaire incohérente)', async (_libelle, mimetype, buffer) => {
      await expect(service.deposer(recu({ mimetype, buffer }), {}, DEPOSANT)).rejects.toThrow(
        new UnsupportedMediaTypeException('Le contenu du fichier ne correspond pas au type déclaré'),
      );
      expect(pilote.ecrire).not.toHaveBeenCalled();
    });

    it('accepte un type déclaré sous une variante (image/jpg)', async () => {
      const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00]);
      await service.deposer(recu({ mimetype: 'image/jpg', buffer: jpeg }), {}, DEPOSANT);
      expect(pilote.ecrire.mock.calls[0][2]).toBe('image/jpeg');
    });

    it.each([[{ entity: 'DossierInscription' }], [{ entityId: 'd-1' }]])(
      'refuse entity sans entityId et inversement (%p)',
      async (dto) => {
        await expect(service.deposer(recu(), dto, DEPOSANT)).rejects.toBeInstanceOf(
          BadRequestException,
        );
      },
    );
  });

  // ── Archivage interne (B-06) ────────────────────────────────────────────

  describe('archiver', () => {
    const archive = {
      typeMime: 'application/pdf',
      nomOriginal: 'RN-2026-00001.pdf',
      deposeParId: DEPOSANT.id,
      entity: 'DocumentGenere',
      entityId: 'doc-1',
    };

    it('archive puis exécute le rappel dans la même transaction que la ligne et son audit', async () => {
      const rappel = jest.fn().mockResolvedValue('ok');

      const { fichier, resultat } = await service.archiver(PDF, archive, rappel);

      expect(resultat).toBe('ok');
      expect(fichier.id).toBe(ID_FICHIER);
      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(rappel).toHaveBeenCalledWith(prisma, expect.objectContaining({ id: ID_FICHIER }));
      expect(prisma.fichierStocke.create.mock.calls[0][0].data).toMatchObject({
        nomOriginal: 'RN-2026-00001.pdf',
        typeMime: 'application/pdf',
        deposeParId: DEPOSANT.id,
        entity: 'DocumentGenere',
        entityId: 'doc-1',
        sha256: createHash('sha256').update(PDF).digest('hex'),
      });
      expect(prisma.auditLog.create.mock.calls[0][0].data).toMatchObject({
        action: AuditAction.CREATE,
        entity: 'FichierStocke',
      });
    });

    it('n’applique pas STORAGE_TYPES_AUTORISES (type imposé par la plateforme)', async () => {
      service = creerService({ STORAGE_TYPES_AUTORISES: 'image/png' });
      await expect(service.archiver(PDF, archive, jest.fn())).resolves.toBeDefined();
    });

    it('rappel en échec : transaction annulée et contenu supprimé', async () => {
      const erreur = new Error('conflit');
      await expect(service.archiver(PDF, archive, jest.fn().mockRejectedValue(erreur))).rejects.toBe(
        erreur,
      );
      expect(pilote.supprimer).toHaveBeenCalledWith(pilote.ecrire.mock.calls[0][0]);
    });

    it.each([
      ['vide', Buffer.alloc(0), BadRequestException],
      ['de type non conforme', PNG, UnsupportedMediaTypeException],
    ])('refuse un contenu %s sans rien écrire', async (_cas, contenu, attendu) => {
      await expect(service.archiver(contenu, archive, jest.fn())).rejects.toBeInstanceOf(attendu);
      expect(pilote.ecrire).not.toHaveBeenCalled();
    });

    it('refuse un contenu trop volumineux (413) et un pilote non configuré (503)', async () => {
      service = creerService({ STORAGE_MAX_BYTES: String(PDF.length) });
      const gros = Buffer.concat([PDF, Buffer.alloc(1)]);
      await expect(service.archiver(gros, archive, jest.fn())).rejects.toBeInstanceOf(
        PayloadTooLargeException,
      );

      service = creerService({}, new Map());
      await expect(service.archiver(PDF, archive, jest.fn())).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
      expect(pilote.ecrire).not.toHaveBeenCalled();
    });
  });

  // ── Lecture ─────────────────────────────────────────────────────────────

  describe('trouver', () => {
    it('renvoie les métadonnées au déposant, sans la clé de stockage', async () => {
      const resultat = await service.trouver(ID_FICHIER, DEPOSANT);
      expect(resultat.id).toBe(ID_FICHIER);
      expect(resultat).not.toHaveProperty('cle');
      expect(resultat).not.toHaveProperty('pilote');
    });

    it('répond 404 à ADMIN : aucun passe-droit implicite', async () => {
      await expect(service.trouver(ID_FICHIER, ADMIN)).rejects.toBeInstanceOf(NotFoundException);
    });

    it('répond 404 (et non 403) à un tiers', async () => {
      await expect(service.trouver(ID_FICHIER, TIERS)).rejects.toThrow(
        new NotFoundException('Fichier introuvable'),
      );
    });

    it('répond 404 pour un fichier inexistant', async () => {
      prisma.fichierStocke.findUnique.mockResolvedValue(null);
      await expect(service.trouver(ID_FICHIER, ADMIN)).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('ouvrirContenu', () => {
    it('ouvre le contenu pour le déposant et journalise la consultation (READ)', async () => {
      const { acces, fichier } = await service.ouvrirContenu(ID_FICHIER, DEPOSANT);

      expect(acces.mode).toBe('flux');
      expect(fichier).not.toHaveProperty('cle');
      expect(pilote.ouvrir).toHaveBeenCalledWith(ligne().cle, { nomTelechargement: 'relevé.pdf' });
      expect(auditData()).toMatchObject({
        action: AuditAction.READ,
        entity: 'FichierStocke',
        entityId: ID_FICHIER,
        utilisateurId: DEPOSANT.id,
        details: { mode: 'flux', pilote: 'local' },
      });
    });

    it('lit par le pilote enregistré sur la ligne après un changement de STORAGE_DRIVER', async () => {
      const supabase = fauxPilote('supabase');
      supabase.ouvrir.mockResolvedValue({ mode: 'redirection', url: 'https://x/signee' });
      const s3 = fauxPilote('s3');
      const pilotes = new Map<NomPiloteStockage, PiloteStockage>([
        ['local', pilote],
        ['supabase', supabase],
        ['s3', s3],
      ]);
      // Dépôts désormais vers S3, fichier écrit autrefois par Supabase.
      service = creerService({ STORAGE_DRIVER: 's3' }, pilotes);
      prisma.fichierStocke.findUnique.mockResolvedValue(ligne({ pilote: 'supabase' }));

      const { acces, fichier } = await service.ouvrirContenu(ID_FICHIER, DEPOSANT);

      expect(supabase.ouvrir).toHaveBeenCalledWith(ligne().cle, { nomTelechargement: 'relevé.pdf' });
      expect(s3.ouvrir).not.toHaveBeenCalled();
      expect(pilote.ouvrir).not.toHaveBeenCalled();
      expect(acces).toEqual({ mode: 'redirection', url: 'https://x/signee' });
      expect(fichier).not.toHaveProperty('pilote');
    });

    it('lit encore un fichier local après le passage à un pilote distant non configuré', async () => {
      service = creerService({ STORAGE_DRIVER: 'supabase' });
      const { acces } = await service.ouvrirContenu(ID_FICHIER, DEPOSANT);
      expect(acces.mode).toBe('flux');
      expect(pilote.ouvrir).toHaveBeenCalled();
    });

    it.each([['supabase'], ['s3'], ['pilote-retire']])(
      'répond 503 si le pilote du fichier (%s) n’est plus configuré, et journalise la cause',
      async (nom) => {
        const journal = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
        prisma.fichierStocke.findUnique.mockResolvedValue(ligne({ pilote: nom }));

        await expect(service.ouvrirContenu(ID_FICHIER, DEPOSANT)).rejects.toThrow(
          new ServiceUnavailableException(MESSAGE_LECTURE_NON_CONFIGUREE),
        );
        expect(journal).toHaveBeenCalledWith(
          expect.stringContaining(`écrit par le pilote « ${nom} », non configuré`),
        );
        expect(pilote.ouvrir).not.toHaveBeenCalled();
        expect(prisma.auditLog.create).not.toHaveBeenCalled();
        journal.mockRestore();
      },
    );

    it('répond 404 (et non 503) à un tiers même si le pilote du fichier n’est plus configuré', async () => {
      prisma.fichierStocke.findUnique.mockResolvedValue(ligne({ pilote: 'supabase' }));
      await expect(service.ouvrirContenu(ID_FICHIER, TIERS)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('répond 404 à un tiers, sans ouvrir le contenu ni journaliser', async () => {
      await expect(service.ouvrirContenu(ID_FICHIER, TIERS)).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(pilote.ouvrir).not.toHaveBeenCalled();
      expect(prisma.auditLog.create).not.toHaveBeenCalled();
    });

    it('répond 404 si le contenu a disparu chez le pilote', async () => {
      const journal = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
      pilote.ouvrir.mockRejectedValue(new ContenuIntrouvableError(ligne().cle));

      await expect(service.ouvrirContenu(ID_FICHIER, DEPOSANT)).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(journal).toHaveBeenCalledWith(expect.stringContaining('Contenu absent'));
      journal.mockRestore();
    });

    it('ne sert pas le contenu si la consultation ne peut pas être journalisée', async () => {
      const flux = Readable.from([PDF]);
      pilote.ouvrir.mockResolvedValue({ mode: 'flux', flux });
      prisma.auditLog.create.mockRejectedValue(new Error('audit impossible'));

      await expect(service.ouvrirContenu(ID_FICHIER, DEPOSANT)).rejects.toThrow('audit impossible');
      expect(flux.destroyed).toBe(true);
    });

    it('rend l’URL signée du pilote supabase', async () => {
      pilote.ouvrir.mockResolvedValue({ mode: 'redirection', url: 'https://x/signee' });
      const { acces } = await service.ouvrirContenu(ID_FICHIER, DEPOSANT);
      expect(acces).toEqual({ mode: 'redirection', url: 'https://x/signee' });
      expect(auditData().details).toMatchObject({ mode: 'redirection' });
    });
  });

  // ── Point d'extension ───────────────────────────────────────────────────

  describe('enregistrerRegleAcces', () => {
    const rattache = ligne({ entity: 'DossierInscription', entityId: 'd-1' });

    it('ouvre l’accès à un tiers quand la règle de l’entité l’accepte', async () => {
      prisma.fichierStocke.findUnique.mockResolvedValue(rattache);
      const regle = jest.fn().mockResolvedValue(true);
      service.enregistrerRegleAcces('DossierInscription', regle);

      await expect(service.trouver(ID_FICHIER, TIERS)).resolves.toMatchObject({ id: ID_FICHIER });
      expect(regle).toHaveBeenCalledWith(TIERS, {
        id: ID_FICHIER,
        deposeParId: DEPOSANT.id,
        entity: 'DossierInscription',
        entityId: 'd-1',
      });
    });

    it('répond 404 quand la règle refuse', async () => {
      prisma.fichierStocke.findUnique.mockResolvedValue(rattache);
      service.enregistrerRegleAcces('DossierInscription', () => false);
      await expect(service.trouver(ID_FICHIER, TIERS)).rejects.toBeInstanceOf(NotFoundException);
    });

    it('n’applique pas la règle d’une autre entité', async () => {
      prisma.fichierStocke.findUnique.mockResolvedValue(rattache);
      service.enregistrerRegleAcces('Requete', () => true);
      await expect(service.trouver(ID_FICHIER, TIERS)).rejects.toBeInstanceOf(NotFoundException);
    });

    it('refuse un second enregistrement pour la même entité', () => {
      service.enregistrerRegleAcces('DossierInscription', () => true);
      expect(() => service.enregistrerRegleAcces('DossierInscription', () => true)).toThrow(
        'déjà enregistrée',
      );
    });
  });
});
