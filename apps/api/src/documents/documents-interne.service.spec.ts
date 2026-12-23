import { createHash } from 'node:crypto';
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { StatutDocumentGenere } from '@prisma/client';
import type { AuditService } from '../common/audit/audit.service';
import type { PrismaService } from '../database/prisma/prisma.service';
import type { StorageService } from '../storage/storage.service';
import { DocumentsInterneService } from './documents-interne.service';

const PDF = Buffer.from('%PDF-1.7\n…contenu…');
const SHA = createHash('sha256').update(PDF).digest('hex');
const fichierRecu = { originalname: 'x.pdf', mimetype: 'application/pdf', size: PDF.length, buffer: PDF };

function construire() {
  const tx = {
    documentGenere: {
      findUnique: jest.fn(),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
  };
  const prisma = {
    $transaction: jest.fn((fn: (client: typeof tx) => unknown) => fn(tx)),
    documentGenere: { findUnique: jest.fn() },
  };
  const audit = { record: jest.fn().mockResolvedValue(undefined) };
  const storage = {
    archiver: jest.fn(
      async (
        _contenu: Buffer,
        _archive: unknown,
        dansTransaction: (t: typeof tx, f: { id: string }) => Promise<unknown>,
      ) => {
        const resultat = await dansTransaction(tx, { id: 'fichier-1' });
        return { fichier: { id: 'fichier-1' }, resultat };
      },
    ),
  };
  const service = new DocumentsInterneService(
    prisma as unknown as PrismaService,
    audit as unknown as AuditService,
    storage as unknown as StorageService,
  );
  return { service, prisma, tx, audit, storage };
}

const enDemande = {
  numero: 'RN-2026-00001',
  statut: StatutDocumentGenere.DEMANDE,
  demandeurId: 'demandeur-1',
  sha256: null,
  fichierId: null,
};

describe('DocumentsInterneService.contenu', () => {
  it('données renvoyées seulement pour un document à générer', async () => {
    const { service, prisma } = construire();
    const ligne = {
      id: 'doc-1',
      numero: 'RN-2026-00001',
      modele: 'DEMONSTRATION_V1',
      statut: StatutDocumentGenere.DEMANDE,
      jetonVerification: 'j',
      demandeLe: new Date(),
      donnees: { titre: 'T' },
    };
    prisma.documentGenere.findUnique.mockResolvedValueOnce(ligne);
    await expect(service.contenu('doc-1')).resolves.toMatchObject({ donnees: { titre: 'T' } });

    prisma.documentGenere.findUnique.mockResolvedValueOnce({ ...ligne, statut: StatutDocumentGenere.GENERE });
    await expect(service.contenu('doc-1')).resolves.toMatchObject({ statut: 'GENERE', donnees: null });

    prisma.documentGenere.findUnique.mockResolvedValueOnce(null);
    await expect(service.contenu('doc-1')).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('DocumentsInterneService.deposerFichier', () => {
  it('archive au nom du demandeur et passe DEMANDE → GENERE dans la transaction du fichier', async () => {
    const { service, prisma, tx, audit, storage } = construire();
    prisma.documentGenere.findUnique.mockResolvedValue(enDemande);

    await expect(service.deposerFichier('doc-1', fichierRecu, SHA)).resolves.toEqual({
      id: 'doc-1',
      numero: 'RN-2026-00001',
      statut: StatutDocumentGenere.GENERE,
      sha256: SHA,
      fichierId: 'fichier-1',
      modifie: true,
    });

    expect(storage.archiver).toHaveBeenCalledWith(
      PDF,
      {
        typeMime: 'application/pdf',
        nomOriginal: 'RN-2026-00001.pdf',
        deposeParId: 'demandeur-1',
        entity: 'DocumentGenere',
        entityId: 'doc-1',
      },
      expect.any(Function),
    );
    expect(tx.documentGenere.updateMany).toHaveBeenCalledWith({
      where: { id: 'doc-1', statut: StatutDocumentGenere.DEMANDE },
      data: {
        statut: StatutDocumentGenere.GENERE,
        sha256: SHA,
        fichierId: 'fichier-1',
        genereLe: expect.any(Date),
      },
    });
    expect(audit.record).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ action: 'UPDATE', entity: 'DocumentGenere', entityId: 'doc-1' }),
    );
  });

  it('400 si aucun fichier ou si l’empreinte déclarée diffère ; rien n’est archivé', async () => {
    const { service, storage } = construire();
    await expect(service.deposerFichier('doc-1', undefined, SHA)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(service.deposerFichier('doc-1', fichierRecu, '0'.repeat(64))).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(storage.archiver).not.toHaveBeenCalled();
  });

  it('rejeu d’un dépôt déjà pris en compte : 200 sans rien écrire', async () => {
    const { service, prisma, storage } = construire();
    prisma.documentGenere.findUnique.mockResolvedValue({
      ...enDemande,
      statut: StatutDocumentGenere.GENERE,
      sha256: SHA,
      fichierId: 'fichier-1',
    });
    await expect(service.deposerFichier('doc-1', fichierRecu, SHA)).resolves.toMatchObject({
      statut: 'GENERE',
      modifie: false,
    });
    expect(storage.archiver).not.toHaveBeenCalled();
  });

  it('409 : déjà généré avec un autre contenu, ou document en échec', async () => {
    const { service, prisma } = construire();
    prisma.documentGenere.findUnique.mockResolvedValueOnce({
      ...enDemande,
      statut: StatutDocumentGenere.GENERE,
      sha256: 'a'.repeat(64),
    });
    await expect(service.deposerFichier('doc-1', fichierRecu, SHA)).rejects.toBeInstanceOf(ConflictException);

    prisma.documentGenere.findUnique.mockResolvedValueOnce({ ...enDemande, statut: StatutDocumentGenere.ECHEC });
    await expect(service.deposerFichier('doc-1', fichierRecu, SHA)).rejects.toBeInstanceOf(ConflictException);
  });

  it('dépôt concurrent perdant : annulé, puis issue acquise renvoyée sans erreur', async () => {
    const { service, prisma, tx } = construire();
    prisma.documentGenere.findUnique
      .mockResolvedValueOnce(enDemande)
      .mockResolvedValueOnce({ ...enDemande, statut: StatutDocumentGenere.GENERE, sha256: SHA, fichierId: 'f-0' });
    tx.documentGenere.updateMany.mockResolvedValueOnce({ count: 0 });

    await expect(service.deposerFichier('doc-1', fichierRecu, SHA)).resolves.toMatchObject({
      fichierId: 'f-0',
      modifie: false,
    });
  });
});

describe('DocumentsInterneService.signalerEchec', () => {
  it('DEMANDE → ECHEC avec motif nettoyé, audité', async () => {
    const { service, tx, audit } = construire();
    tx.documentGenere.findUnique.mockResolvedValue(enDemande);

    await expect(service.signalerEchec('doc-1', ' Modèle\ninconnu ')).resolves.toMatchObject({
      statut: 'ECHEC',
      modifie: true,
    });
    expect(tx.documentGenere.updateMany).toHaveBeenCalledWith({
      where: { id: 'doc-1', statut: StatutDocumentGenere.DEMANDE },
      data: { statut: StatutDocumentGenere.ECHEC, motifEchec: 'Modèle inconnu' },
    });
    expect(audit.record).toHaveBeenCalledWith(tx, expect.objectContaining({ action: 'UPDATE' }));
  });

  it('déjà en échec : sans effet ; généré : 409 ; motif vide : 400', async () => {
    const { service, tx, audit } = construire();
    tx.documentGenere.findUnique.mockResolvedValueOnce({ ...enDemande, statut: StatutDocumentGenere.ECHEC });
    await expect(service.signalerEchec('doc-1', 'x')).resolves.toMatchObject({ modifie: false });

    tx.documentGenere.findUnique.mockResolvedValueOnce({ ...enDemande, statut: StatutDocumentGenere.GENERE });
    await expect(service.signalerEchec('doc-1', 'x')).rejects.toBeInstanceOf(ConflictException);

    await expect(service.signalerEchec('doc-1', '\n\t')).rejects.toBeInstanceOf(BadRequestException);
    expect(audit.record).not.toHaveBeenCalled();
  });
});
