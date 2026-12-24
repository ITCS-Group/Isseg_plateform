import { ConflictException, NotFoundException } from '@nestjs/common';
import { Prisma, StatutDossier } from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import { DossierInscriptionCreationService } from './dossier-inscription-creation.service';

interface TxMock {
  etudiant: { findUnique: jest.Mock };
  anneeUniversitaire: { findUnique: jest.Mock };
  classe: { findUnique: jest.Mock };
  dossierInscription: { findUnique: jest.Mock; create: jest.Mock };
  registrationHistory: { create: jest.Mock };
  outboxEvent: { create: jest.Mock };
  auditLog: { create: jest.Mock };
}

const ACTEUR = 'acteur-scolarite';
const CREE_LE = new Date('2026-12-19T09:00:00.000Z');

const DTO = {
  etudiantId: 'etu-1',
  anneeId: 'annee-1',
  classeId: 'classe-1',
  documentsFournis: ['Acte de naissance', 'Relevé du baccalauréat'],
};

describe('DossierInscriptionCreationService', () => {
  let tx: TxMock;
  let prisma: { $transaction: jest.Mock };
  let audit: AuditService;
  let service: DossierInscriptionCreationService;

  beforeEach(() => {
    tx = {
      etudiant: { findUnique: jest.fn().mockResolvedValue({ id: 'etu-1' }) },
      anneeUniversitaire: { findUnique: jest.fn().mockResolvedValue({ id: 'annee-1' }) },
      classe: { findUnique: jest.fn().mockResolvedValue({ id: 'classe-1' }) },
      dossierInscription: {
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockImplementation(({ data }) =>
          Promise.resolve({ id: 'dossier-1', ...data, version: 1, createdAt: CREE_LE }),
        ),
      },
      registrationHistory: { create: jest.fn().mockResolvedValue({}) },
      outboxEvent: { create: jest.fn() },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
    };
    prisma = { $transaction: jest.fn((cb: (t: TxMock) => unknown) => cb(tx)) };
    audit = new AuditService();
    jest.spyOn(audit, 'record');
    service = new DossierInscriptionCreationService(prisma as never, audit);
  });

  function expectAucuneEcriture() {
    expect(tx.dossierInscription.create).not.toHaveBeenCalled();
    expect(tx.registrationHistory.create).not.toHaveBeenCalled();
    expect(audit.record).not.toHaveBeenCalled();
  }

  it('crée un dossier BROUILLON, version 1, dans une transaction', async () => {
    const resultat = await service.create(DTO, ACTEUR);

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(tx.dossierInscription.create.mock.calls[0][0].data).toEqual({
      etudiantId: 'etu-1',
      anneeId: 'annee-1',
      classeId: 'classe-1',
      documentsFournis: DTO.documentsFournis,
      statutDossier: StatutDossier.BROUILLON,
      typeDossier: 'INSCRIPTION',
    });
    expect(resultat).toEqual({
      id: 'dossier-1',
      etudiantId: 'etu-1',
      anneeId: 'annee-1',
      classeId: 'classe-1',
      documentsFournis: DTO.documentsFournis,
      statutDossier: StatutDossier.BROUILLON,
      typeDossier: 'INSCRIPTION',
      version: 1,
      createdAt: CREE_LE,
    });
  });

  it('pièces absentes : liste vide', async () => {
    await service.create({ etudiantId: 'etu-1', anneeId: 'annee-1', classeId: 'classe-1' }, ACTEUR);

    expect(tx.dossierInscription.create.mock.calls[0][0].data.documentsFournis).toEqual([]);
  });

  it('écrit l’entrée initiale de RegistrationHistory : (aucun état) → BROUILLON', async () => {
    await service.create(DTO, ACTEUR);

    expect(tx.registrationHistory.create).toHaveBeenCalledWith({
      data: {
        dossierId: 'dossier-1',
        fromStatus: null,
        toStatus: StatutDossier.BROUILLON,
        changedBy: ACTEUR,
        changedAt: CREE_LE,
        comment: null,
      },
    });
    // Pas d'événement outbox : les événements du workflow commencent à la soumission.
    expect(tx.outboxEvent.create).not.toHaveBeenCalled();
  });

  it('journalise la création via `tx`, sans donnée personnelle', async () => {
    await service.create(DTO, ACTEUR);

    expect(audit.record).toHaveBeenCalledTimes(1);
    expect(audit.record).toHaveBeenCalledWith(tx, {
      action: 'CREATE',
      entity: 'DossierInscription',
      entityId: 'dossier-1',
      actorId: ACTEUR,
      details: {
        etudiantId: 'etu-1',
        anneeId: 'annee-1',
        classeId: 'classe-1',
        statutDossier: StatutDossier.BROUILLON,
        nombreDocumentsFournis: 2,
        typeDossier: 'INSCRIPTION',
      },
    });
  });

  it('type du dossier : réinscription par défaut si l’étudiant a un matricule, valeur explicite respectée', async () => {
    tx.etudiant.findUnique.mockResolvedValue({ id: 'etu-1', matriculeUnique: 'ISSEG-2025-0001' });
    await service.create(DTO, ACTEUR);
    expect(tx.dossierInscription.create.mock.calls[0][0].data.typeDossier).toBe('REINSCRIPTION');

    await service.create({ ...DTO, typeDossier: 'INSCRIPTION' }, ACTEUR);
    expect(tx.dossierInscription.create.mock.calls[1][0].data.typeDossier).toBe('INSCRIPTION');
  });

  it('échec de l’audit : l’erreur remonte (transaction annulée)', async () => {
    tx.auditLog.create.mockRejectedValueOnce(new Error('audit indisponible'));

    await expect(service.create(DTO, ACTEUR)).rejects.toThrow('audit indisponible');
  });

  it.each([
    ['étudiant', 'etudiant', /Étudiant introuvable/],
    ['année universitaire', 'anneeUniversitaire', /Année universitaire introuvable/],
    ['classe', 'classe', /Classe introuvable/],
  ] as const)('404 si %s inexistant(e), aucune écriture', async (_libelle, modele, message) => {
    tx[modele].findUnique.mockResolvedValue(null);

    const erreur = service.create(DTO, ACTEUR);
    await expect(erreur).rejects.toBeInstanceOf(NotFoundException);
    await expect(erreur).rejects.toThrow(message);
    expectAucuneEcriture();
  });

  it('409 si un dossier existe déjà pour cet étudiant et cette année, aucune écriture', async () => {
    tx.dossierInscription.findUnique.mockResolvedValue({ id: 'dossier-existant' });

    await expect(service.create(DTO, ACTEUR)).rejects.toBeInstanceOf(ConflictException);
    expect(tx.dossierInscription.findUnique).toHaveBeenCalledWith({
      where: { etudiantId_anneeId: { etudiantId: 'etu-1', anneeId: 'annee-1' } },
      select: { id: true },
    });
    expectAucuneEcriture();
  });

  it('création concurrente (P2002 sur etudiantId+anneeId) : 409', async () => {
    tx.dossierInscription.create.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
        code: 'P2002',
        clientVersion: '5.22.0',
        meta: { target: ['etudiantId', 'anneeId'] },
      }),
    );

    await expect(service.create(DTO, ACTEUR)).rejects.toBeInstanceOf(ConflictException);
  });
});
