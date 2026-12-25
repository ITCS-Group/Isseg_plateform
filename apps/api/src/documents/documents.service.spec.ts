import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { type Prisma, StatutDocumentGenere } from '@prisma/client';
import type { AuthenticatedUser } from '../auth/interfaces/auth.interfaces';
import type { AuditService } from '../common/audit/audit.service';
import type { PrismaService } from '../database/prisma/prisma.service';
import type { OutboxService } from '../outbox/outbox.service';
import type { StorageService } from '../storage/storage.service';
import type { RegleAccesFichier } from '../storage/storage.types';
import { DocumentsService, MODELE_DEMONSTRATION, TAILLE_MAX_DONNEES_OCTETS } from './documents.service';
import type { NumerotationService } from './numerotation.service';

const JETON = 'A'.repeat(32);

function ligneDocument(surcharge: Record<string, unknown> = {}) {
  return {
    id: 'doc-1',
    numero: 'RN-2026-00001',
    registre: { code: 'RELEVE_NOTES' },
    modele: 'RELEVE_NOTES_V1',
    entity: null,
    entityId: null,
    statut: StatutDocumentGenere.DEMANDE,
    sha256: null,
    fichierId: null,
    demandeurId: 'demandeur-1',
    motifEchec: null,
    demandeLe: new Date('2026-06-01T00:00:00Z'),
    genereLe: null,
    revoqueLe: null,
    motifRevocation: null,
    jetonVerification: JETON,
    ...surcharge,
  };
}

function utilisateur(id: string, roles: string[] = []): AuthenticatedUser {
  return { id, email: 'x@t', nom: 'N', prenom: 'P', estActif: true, roles, permissions: [] };
}

function construire() {
  const tx = {
    documentGenere: {
      create: jest.fn().mockResolvedValue({ id: 'doc-1', numero: 'RN-2026-00001', jetonVerification: JETON }),
      findUnique: jest.fn(),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
  };
  const prisma = {
    $transaction: jest.fn((fn: (client: typeof tx) => unknown) => fn(tx)),
    documentGenere: {
      findUnique: jest.fn(),
      findUniqueOrThrow: jest.fn().mockResolvedValue(ligneDocument()),
      findMany: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
    },
  };
  const audit = { record: jest.fn().mockResolvedValue(undefined) };
  const outbox = { publier: jest.fn().mockResolvedValue({ id: 'evt-1' }) };
  const numerotation = {
    attribuer: jest
      .fn()
      .mockResolvedValue({ registreId: 'reg-1', annee: 2026, sequence: 1, numero: 'RN-2026-00001' }),
  };
  const regles = new Map<string, RegleAccesFichier>();
  const storage = {
    enregistrerRegleAcces: jest.fn((entity: string, regle: RegleAccesFichier) => regles.set(entity, regle)),
  };
  const service = new DocumentsService(
    prisma as unknown as PrismaService,
    audit as unknown as AuditService,
    outbox as unknown as OutboxService,
    numerotation as unknown as NumerotationService,
    storage as unknown as StorageService,
  );
  return { service, prisma, tx, audit, outbox, numerotation, regles };
}

describe('DocumentsService.demander', () => {
  const demande = {
    registre: 'RELEVE_NOTES',
    modele: 'RELEVE_NOTES_V1',
    entity: 'Inscription',
    entityId: 'ins-1',
    donnees: { nom: 'Diallo', moyenne: 12.5 },
    demandeurId: 'demandeur-1',
    date: new Date('2026-06-01T00:00:00Z'),
  };

  it('numéro, document, événement et audit dans la transaction de l’appelant, sans les données', async () => {
    const { service, tx, audit, outbox, numerotation } = construire();
    const client = tx as unknown as Prisma.TransactionClient;

    await expect(service.demander(client, demande)).resolves.toEqual({
      id: 'doc-1',
      numero: 'RN-2026-00001',
      jetonVerification: JETON,
    });

    expect(numerotation.attribuer).toHaveBeenCalledWith(client, 'RELEVE_NOTES', demande.date);
    const donneesCreation = tx.documentGenere.create.mock.calls[0][0].data;
    expect(donneesCreation).toMatchObject({
      registreId: 'reg-1',
      annee: 2026,
      sequence: 1,
      numero: 'RN-2026-00001',
      modele: 'RELEVE_NOTES_V1',
      entity: 'Inscription',
      entityId: 'ins-1',
      demandeurId: 'demandeur-1',
      demandeLe: demande.date,
    });
    expect(donneesCreation.jetonVerification).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(outbox.publier).toHaveBeenCalledWith(client, {
      eventType: 'DocumentGenerationDemandee',
      aggregateId: 'doc-1',
      payload: { documentId: 'doc-1' },
    });
    expect(audit.record).toHaveBeenCalledWith(client, expect.objectContaining({ action: 'CREATE' }));
    expect(JSON.stringify(audit.record.mock.calls[0][1])).not.toContain('Diallo');
  });

  it('numéro déjà attribué par le module métier : repris, aucun second numéro consommé', async () => {
    const { service, tx, numerotation } = construire();
    const numeroAttribue = { registreId: 'reg-9', annee: 2026, sequence: 7, numero: 'LIQ-2026-00007' };
    await service.demander(tx as unknown as Prisma.TransactionClient, { ...demande, numeroAttribue });
    expect(numerotation.attribuer).not.toHaveBeenCalled();
    expect(tx.documentGenere.create.mock.calls[0][0].data).toMatchObject(numeroAttribue);
  });

  it('deux demandes : deux jetons différents', async () => {
    const { service, tx } = construire();
    const client = tx as unknown as Prisma.TransactionClient;
    await service.demander(client, demande);
    await service.demander(client, demande);
    const [a, b] = tx.documentGenere.create.mock.calls.map((c) => c[0].data.jetonVerification);
    expect(a).not.toBe(b);
  });

  it.each([
    ['modèle sans version', { modele: 'RELEVE_NOTES' }],
    ['modèle en minuscules', { modele: 'releve_v1' }],
    ['entity sans entityId', { entityId: undefined }],
    ['données non objet', { donnees: [1, 2] as unknown as Record<string, unknown> }],
    ['données trop volumineuses', { donnees: { x: 'a'.repeat(TAILLE_MAX_DONNEES_OCTETS) } }],
  ])('400 et aucun numéro consommé : %s', async (_cas, surcharge) => {
    const { service, tx, numerotation } = construire();
    await expect(
      service.demander(tx as unknown as Prisma.TransactionClient, { ...demande, ...surcharge }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(numerotation.attribuer).not.toHaveBeenCalled();
  });

  it('démonstration : modèle DEMONSTRATION_V1 au nom de l’ADMIN', async () => {
    const { service, tx } = construire();
    await service.demanderDemonstration({ registre: 'DEMO', titre: ' T ', texte: ' X ' }, 'admin-1');
    expect(tx.documentGenere.create.mock.calls[0][0].data).toMatchObject({
      modele: MODELE_DEMONSTRATION,
      donnees: { titre: 'T', texte: 'X' },
      demandeurId: 'admin-1',
    });
  });
});

describe('DocumentsService.findOne — lecture', () => {
  it('demandeur et ADMIN lisent ; jamais les données', async () => {
    const { service, prisma } = construire();
    prisma.documentGenere.findUnique.mockResolvedValue(ligneDocument());

    await expect(service.findOne('doc-1', utilisateur('demandeur-1'))).resolves.toMatchObject({
      registre: 'RELEVE_NOTES',
      jetonVerification: JETON,
    });
    await expect(service.findOne('doc-1', utilisateur('a', ['ADMIN']))).resolves.toBeDefined();
    expect(prisma.documentGenere.findUnique.mock.calls[0][0].select.donnees).toBeUndefined();
  });

  it('autre utilisateur : 404, sauf règle du modèle', async () => {
    const { service, prisma } = construire();
    prisma.documentGenere.findUnique.mockResolvedValue(ligneDocument());
    await expect(service.findOne('doc-1', utilisateur('autre'))).rejects.toBeInstanceOf(NotFoundException);

    const regle = jest.fn().mockResolvedValue(true);
    service.enregistrerRegleLecture('RELEVE_NOTES_V1', regle);
    await expect(service.findOne('doc-1', utilisateur('autre'))).resolves.toBeDefined();
    expect(regle).toHaveBeenCalledWith(expect.objectContaining({ id: 'autre' }), {
      id: 'doc-1',
      modele: 'RELEVE_NOTES_V1',
      entity: null,
      entityId: null,
      demandeurId: 'demandeur-1',
    });
  });

  it('une seule règle par modèle, modèle bien formé', () => {
    const { service } = construire();
    service.enregistrerRegleLecture('RELEVE_NOTES_V1', () => true);
    expect(() => service.enregistrerRegleLecture('RELEVE_NOTES_V1', () => true)).toThrow();
    expect(() => service.enregistrerRegleLecture('pas-un-modele', () => true)).toThrow();
  });
});

describe('DocumentsService — règle d’accès au PDF archivé', () => {
  function regleStockage() {
    const contexte = construire();
    contexte.service.onModuleInit();
    return { ...contexte, regle: contexte.regles.get('DocumentGenere') as RegleAccesFichier };
  }
  const fichier = { id: 'f-1', deposeParId: 'demandeur-1', entity: 'DocumentGenere', entityId: 'doc-1' };

  it('enregistrée pour l’entité DocumentGenere ; aucun passe-droit ADMIN', async () => {
    const { regle, prisma } = regleStockage();
    prisma.documentGenere.findUnique.mockResolvedValue({ ...ligneDocument(), fichierId: 'f-1' });
    await expect(regle(utilisateur('a', ['ADMIN']), fichier)).resolves.toBe(false);
  });

  it('ouverte par la règle du modèle, si le fichier est bien celui du document', async () => {
    const { regle, prisma, service } = regleStockage();
    service.enregistrerRegleLecture('RELEVE_NOTES_V1', () => true);

    prisma.documentGenere.findUnique.mockResolvedValue({ ...ligneDocument(), fichierId: 'f-1' });
    await expect(regle(utilisateur('etudiant'), fichier)).resolves.toBe(true);

    prisma.documentGenere.findUnique.mockResolvedValue({ ...ligneDocument(), fichierId: 'autre' });
    await expect(regle(utilisateur('etudiant'), fichier)).resolves.toBe(false);
    await expect(regle(utilisateur('etudiant'), { ...fichier, entityId: null })).resolves.toBe(false);
  });
});

describe('DocumentsService.verifier — public', () => {
  it('jeton mal formé : 404 sans requête', async () => {
    const { service, prisma } = construire();
    await expect(service.verifier('court')).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.documentGenere.findUnique).not.toHaveBeenCalled();
  });

  it('jeton inconnu : 404', async () => {
    const { service, prisma } = construire();
    prisma.documentGenere.findUnique.mockResolvedValue(null);
    await expect(service.verifier(JETON)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('document généré : valide, empreinte et date de génération, rien d’autre', async () => {
    const { service, prisma } = construire();
    const genereLe = new Date('2026-06-02T00:00:00Z');
    prisma.documentGenere.findUnique.mockResolvedValue({
      numero: 'RN-2026-00001',
      statut: StatutDocumentGenere.GENERE,
      sha256: 'f'.repeat(64),
      demandeLe: new Date('2026-06-01T00:00:00Z'),
      genereLe,
      revoqueLe: null,
      registre: { libelle: 'Relevés de notes' },
    });
    await expect(service.verifier(JETON)).resolves.toEqual({
      numero: 'RN-2026-00001',
      type: 'Relevés de notes',
      date: genereLe,
      sha256: 'f'.repeat(64),
      valide: true,
      revoqueLe: null,
    });
  });

  it('document révoqué : non valide, daté, empreinte conservée, motif ni lu ni renvoyé', async () => {
    const { service, prisma } = construire();
    const revoqueLe = new Date('2026-07-01T00:00:00Z');
    prisma.documentGenere.findUnique.mockResolvedValue({
      numero: 'RN-2026-00001',
      statut: StatutDocumentGenere.GENERE,
      sha256: 'f'.repeat(64),
      demandeLe: new Date('2026-06-01T00:00:00Z'),
      genereLe: new Date('2026-06-02T00:00:00Z'),
      revoqueLe,
      registre: { libelle: 'Relevés de notes' },
    });
    await expect(service.verifier(JETON)).resolves.toMatchObject({
      valide: false,
      revoqueLe,
      sha256: 'f'.repeat(64),
    });
    expect(prisma.documentGenere.findUnique.mock.calls[0][0].select.motifRevocation).toBeUndefined();
  });

  it('document non généré : non valide', async () => {
    const { service, prisma } = construire();
    prisma.documentGenere.findUnique.mockResolvedValue({
      numero: 'RN-2026-00001',
      statut: StatutDocumentGenere.ECHEC,
      sha256: null,
      demandeLe: new Date('2026-06-01T00:00:00Z'),
      genereLe: null,
      registre: { libelle: 'Relevés de notes' },
    });
    await expect(service.verifier(JETON)).resolves.toMatchObject({ valide: false, sha256: null });
  });
});

describe('DocumentsService.relancer', () => {
  it('ECHEC → DEMANDE, même numéro, nouvel événement, audit UPDATE', async () => {
    const { service, tx, outbox, audit } = construire();
    tx.documentGenere.findUnique.mockResolvedValue({
      statut: StatutDocumentGenere.ECHEC,
      numero: 'RN-2026-00001',
      motifEchec: 'Modèle inconnu',
    });

    await service.relancer('doc-1', 'admin-1');

    expect(tx.documentGenere.updateMany).toHaveBeenCalledWith({
      where: { id: 'doc-1', statut: StatutDocumentGenere.ECHEC, revoqueLe: null },
      data: { statut: StatutDocumentGenere.DEMANDE, motifEchec: null },
    });
    expect(outbox.publier).toHaveBeenCalledWith(tx, expect.objectContaining({ aggregateId: 'doc-1' }));
    expect(audit.record).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ action: 'UPDATE', actorId: 'admin-1' }),
    );
  });

  it('404 / 409 selon l’état ; 409 si une relance concurrente a gagné', async () => {
    const { service, tx, outbox } = construire();
    tx.documentGenere.findUnique.mockResolvedValueOnce(null);
    await expect(service.relancer('doc-1', 'a')).rejects.toBeInstanceOf(NotFoundException);

    tx.documentGenere.findUnique.mockResolvedValueOnce({ statut: StatutDocumentGenere.GENERE });
    await expect(service.relancer('doc-1', 'a')).rejects.toBeInstanceOf(ConflictException);

    tx.documentGenere.findUnique.mockResolvedValueOnce({
      statut: StatutDocumentGenere.ECHEC,
      revoqueLe: new Date(),
    });
    await expect(service.relancer('doc-1', 'a')).rejects.toThrow(/révoqué/);

    tx.documentGenere.findUnique.mockResolvedValueOnce({ statut: StatutDocumentGenere.ECHEC });
    tx.documentGenere.updateMany.mockResolvedValueOnce({ count: 0 });
    await expect(service.relancer('doc-1', 'a')).rejects.toBeInstanceOf(ConflictException);
    expect(outbox.publier).not.toHaveBeenCalled();
  });
});

describe('DocumentsService.revoquer', () => {
  const revocation = { documentId: 'doc-1', motif: '  Établi par erreur ', acteurId: 'admin-1' };

  it('date, auteur, motif et audit dans la transaction de l’appelant ; motif hors de l’audit', async () => {
    const { service, tx, audit, prisma } = construire();
    tx.documentGenere.findUnique.mockResolvedValue({
      numero: 'RN-2026-00001',
      statut: StatutDocumentGenere.GENERE,
    });

    await expect(service.revoquer(tx as unknown as Prisma.TransactionClient, revocation)).resolves.toBe(true);

    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(tx.documentGenere.updateMany).toHaveBeenCalledWith({
      where: { id: 'doc-1', revoqueLe: null },
      data: { revoqueLe: expect.any(Date), revoqueParId: 'admin-1', motifRevocation: 'Établi par erreur' },
    });
    expect(audit.record).toHaveBeenCalledWith(tx, {
      action: 'UPDATE',
      entity: 'DocumentGenere',
      entityId: 'doc-1',
      actorId: 'admin-1',
      details: { operation: 'revocation', numero: 'RN-2026-00001', statut: 'GENERE' },
    });
  });

  it('déjà révoqué : sans effet pour un module, 409 pour ADMIN ; inconnu : 404 ; motif vide : 400', async () => {
    const { service, tx, audit } = construire();
    const client = tx as unknown as Prisma.TransactionClient;
    tx.documentGenere.findUnique.mockResolvedValue({ numero: 'RN-1', statut: StatutDocumentGenere.GENERE });
    tx.documentGenere.updateMany.mockResolvedValue({ count: 0 });
    await expect(service.revoquer(client, revocation)).resolves.toBe(false);
    await expect(service.revoquerParAdmin('doc-1', 'Erreur', 'admin-1')).rejects.toBeInstanceOf(
      ConflictException,
    );

    tx.documentGenere.findUnique.mockResolvedValue(null);
    await expect(service.revoquer(client, revocation)).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.revoquer(client, { ...revocation, motif: '  ' })).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(audit.record).not.toHaveBeenCalled();
  });
});

describe('DocumentsService.findAll', () => {
  it('paginé, filtres transmis, jamais les données', async () => {
    const { service, prisma } = construire();
    prisma.documentGenere.findMany.mockResolvedValue([ligneDocument()]);
    prisma.documentGenere.count.mockResolvedValue(41);

    const page = await service.findAll({ page: 3, limit: 20, registre: 'RELEVE_NOTES', statut: 'ECHEC' });

    const appel = prisma.documentGenere.findMany.mock.calls[0][0];
    expect(appel).toMatchObject({
      where: { statut: 'ECHEC', registre: { code: 'RELEVE_NOTES' } },
      skip: 40,
      take: 20,
    });
    expect(appel.select.donnees).toBeUndefined();
    expect(appel.select.jetonVerification).toBeUndefined();
    expect(page.meta).toEqual({ total: 41, page: 3, limit: 20, totalPages: 3 });
    expect(page.data[0].registre).toBe('RELEVE_NOTES');
  });
});
