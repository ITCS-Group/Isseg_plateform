import { ConflictException, ForbiddenException, UnprocessableEntityException } from '@nestjs/common';
import { Prisma, StatutDiplome } from '@prisma/client';
import { DiplomesService, empreinteDonnees } from './diplomes.service';
import { lireConfigDocumentsOfficiels } from './documents-officiels.config';

const SCOL = { id: 'user-scol', roles: ['SCOLARITE'] };
const CHEF = { id: 'user-chef', roles: ['CHEF_DEPARTEMENT'] };
const DG = { id: 'user-dg', roles: ['DIRECTEUR_GENERAL'] };
const ID = 'dip-1';

function ligne(over: Record<string, unknown> = {}) {
  return {
    id: ID,
    anneeId: 'annee-1',
    departementId: 'dep-1',
    intitule: 'Licence professionnelle',
    mention: null,
    statut: StatutDiplome.ELABORE,
    signeDepartementLe: null,
    signeDepartementParId: null,
    signeDirectionLe: null,
    signeDirectionParId: null,
    version: 1,
    createdAt: new Date('2026-12-01'),
    etudiant: {
      id: 'etu-1',
      userId: 'user-etu',
      matriculeUnique: 'ISSEG-1',
      utilisateur: { nom: 'Bah', prenom: 'A' },
    },
    annee: { libelle: '2026-2027' },
    document: null,
    donnees: { intitule: 'Licence professionnelle' },
    empreinte: 'e'.repeat(64),
    elaboreParId: SCOL.id,
    delivreLe: null,
    remisA: null,
    rejeteLe: null,
    motifRejet: null,
    annuleLe: null,
    motifAnnulation: null,
    journal: [],
    ...over,
  };
}

describe('DiplomesService (S-05)', () => {
  // Doubles de Prisma : structure libre, seules les méthodes appelées sont simulées.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let tx: Record<string, any>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let prisma: Record<string, any>;
  let audit: { record: jest.Mock };
  let notifications: { notifier: jest.Mock };
  let documents: { demander: jest.Mock; revoquer: jest.Mock; enregistrerRegleLecture: jest.Mock };

  const service = (env: Record<string, string> = {}) =>
    new DiplomesService(
      prisma as never,
      audit as never,
      notifications as never,
      documents as never,
      lireConfigDocumentsOfficiels(env),
    );

  beforeEach(() => {
    tx = {
      diplome: {
        create: jest.fn().mockResolvedValue({ id: ID }),
        findUnique: jest.fn().mockResolvedValue(ligne()),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      journalDiplome: { create: jest.fn() },
      utilisateur: {
        findMany: jest.fn().mockResolvedValue([
          { id: CHEF.id, nom: 'Chef', prenom: 'C' },
          { id: DG.id, nom: 'Directeur', prenom: 'D' },
        ]),
      },
    };
    prisma = {
      $transaction: jest.fn((fn: (t: unknown) => unknown) => fn(tx)),
      etudiant: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'etu-1',
          matriculeUnique: 'ISSEG-1',
          ine: 'INE-1',
          dateNaissance: new Date('2002-03-04'),
          utilisateur: { nom: 'Bah', prenom: 'A' },
        }),
      },
      inscription: {
        findUnique: jest.fn().mockResolvedValue({
          anneeUniversitaire: { libelle: '2026-2027' },
          classe: { filiere: { code: 'SEDU', nom: 'Sciences', departement: { id: 'dep-1', nom: 'FEAE' } } },
        }),
      },
      personnel: {
        findUnique: jest.fn().mockResolvedValue({ actif: true, departementDirige: { id: 'dep-1' } }),
      },
      diplome: { findUnique: jest.fn().mockResolvedValue(ligne()) },
      registreNumerotation: { findUnique: jest.fn().mockResolvedValue({ actif: true }) },
    };
    audit = { record: jest.fn() };
    notifications = { notifier: jest.fn() };
    documents = {
      demander: jest.fn().mockResolvedValue({ id: 'doc-1', numero: 'DIP-2027-00001' }),
      revoquer: jest.fn().mockResolvedValue(true),
      enregistrerRegleLecture: jest.fn(),
    };
  });

  it('élaboration : données figées et empreinte, clé en vigueur, chefs du département notifiés', async () => {
    await service().elaborer(
      { matricule: 'ISSEG-1', anneeId: 'annee-1', intitule: 'Licence professionnelle' },
      SCOL,
    );
    const data = tx.diplome.create.mock.calls[0][0].data;
    expect(data).toMatchObject({
      departementId: 'dep-1',
      cleEnVigueur: 'etu-1:annee-1',
      elaboreParId: SCOL.id,
      donnees: { etudiant: { matricule: 'ISSEG-1', dateNaissance: '2002-03-04' }, departement: 'FEAE' },
    });
    expect(data.empreinte).toBe(empreinteDonnees(data.donnees));
    expect(tx.utilisateur.findMany.mock.calls[0][0].where.personnel).toEqual({
      actif: true,
      departementDirige: { id: 'dep-1' },
    });
  });

  it('élaboration : filière sans département (422), diplôme déjà en vigueur (409)', async () => {
    prisma.inscription.findUnique.mockResolvedValueOnce({
      anneeUniversitaire: { libelle: '2026-2027' },
      classe: { filiere: { code: 'SEDU', nom: 'Sciences', departement: null } },
    });
    const dto = { matricule: 'ISSEG-1', anneeId: 'annee-1', intitule: 'Licence' };
    await expect(service().elaborer(dto, SCOL)).rejects.toBeInstanceOf(UnprocessableEntityException);
    prisma.$transaction.mockRejectedValueOnce(
      new Prisma.PrismaClientKnownRequestError('unique', { code: 'P2002', clientVersion: 'x' }),
    );
    await expect(service().elaborer(dto, SCOL)).rejects.toBeInstanceOf(ConflictException);
  });

  it('signature du département : seul le chef du département de la filière', async () => {
    prisma.personnel.findUnique.mockResolvedValueOnce({ actif: true, departementDirige: { id: 'dep-2' } });
    await expect(service().signerDepartement(ID, { version: 1 }, CHEF)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    prisma.personnel.findUnique.mockResolvedValueOnce({ actif: false, departementDirige: { id: 'dep-1' } });
    await expect(service().signerDepartement(ID, { version: 1 }, CHEF)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    await service().signerDepartement(ID, { version: 1 }, CHEF);
    expect(tx.diplome.updateMany.mock.calls[0][0]).toMatchObject({
      where: { id: ID, version: 1 },
      data: { statut: 'SIGNE_DEPARTEMENT', signeDepartementParId: CHEF.id },
    });
  });

  it('signature de la direction : après le département, personne distincte, document demandé', async () => {
    tx.diplome.findUnique.mockResolvedValueOnce(ligne());
    await expect(service().signerDirection(ID, { version: 1 }, DG)).rejects.toThrow(/statut ELABORE/);

    const signe = ligne({
      statut: 'SIGNE_DEPARTEMENT',
      signeDepartementLe: new Date('2026-12-10'),
      signeDepartementParId: CHEF.id,
    });
    tx.diplome.findUnique.mockResolvedValueOnce(signe);
    const cumul = { id: CHEF.id, roles: ['CHEF_DEPARTEMENT', 'DIRECTEUR_GENERAL'] };
    await expect(service().signerDirection(ID, { version: 1 }, cumul)).rejects.toBeInstanceOf(
      ForbiddenException,
    );

    tx.diplome.findUnique.mockResolvedValueOnce(signe);
    await service().signerDirection(ID, { version: 1 }, DG);
    expect(documents.demander).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        registre: 'DIPLOMES',
        modele: 'DIPLOME_V1',
        entity: 'Diplome',
        entityId: ID,
        donnees: expect.objectContaining({
          empreinte: signe.empreinte,
          signatures: {
            departement: { nom: 'Chef', prenom: 'C', date: '2026-12-10' },
            direction: expect.objectContaining({ nom: 'Directeur' }),
          },
        }),
      }),
    );
    expect(tx.diplome.updateMany.mock.calls[0][0].data).toMatchObject({
      statut: 'SIGNE_DIRECTION',
      signeDirectionParId: DG.id,
      documentId: 'doc-1',
    });
  });

  it('signature de la direction : registre DIPLOMES absent → 409', async () => {
    prisma.registreNumerotation.findUnique.mockResolvedValueOnce(null);
    await expect(service().signerDirection(ID, { version: 1 }, DG)).rejects.toThrow(/DIPLOMES/);
  });

  it('rejet : la Scolarité ou le signataire attendu seulement', async () => {
    const dto = { version: 1, motif: 'Intitulé erroné' };
    await expect(service().rejeter(ID, dto, DG)).rejects.toBeInstanceOf(ForbiddenException);
    await service().rejeter(ID, dto, CHEF);
    expect(tx.diplome.updateMany.mock.calls[0][0].data).toMatchObject({
      statut: 'REJETE',
      motifRejet: 'Intitulé erroné',
      cleEnVigueur: null,
    });
    tx.diplome.findUnique.mockResolvedValueOnce(ligne({ statut: 'SIGNE_DIRECTION' }));
    await expect(service().rejeter(ID, dto, SCOL)).rejects.toThrow(/statut SIGNE_DIRECTION/);
  });

  it('délivrance : refusée pour un diplôme dont le document est révoqué', async () => {
    tx.diplome.findUnique.mockResolvedValue(
      ligne({
        statut: 'SIGNE_DIRECTION',
        documentId: 'doc-1',
        document: {
          id: 'doc-1',
          numero: 'DIP-1',
          statut: 'GENERE',
          fichierId: 'f-1',
          revoqueLe: new Date('2026-12-02'),
        },
      }),
    );
    await expect(service().delivrer(ID, { version: 1, remisA: 'Titulaire' }, SCOL)).rejects.toThrow(
      /révoqué/,
    );
    expect(tx.diplome.updateMany).not.toHaveBeenCalled();
  });

  it('annulation : document révoqué, clé libérée, étudiant et signataires notifiés', async () => {
    const dto = { version: 1, motif: 'Mention erronée' };
    await expect(service().annuler(ID, dto, SCOL)).rejects.toThrow(/statut ELABORE/);
    expect(documents.revoquer).not.toHaveBeenCalled();

    tx.diplome.findUnique.mockResolvedValue(
      ligne({
        statut: 'DELIVRE',
        signeDepartementParId: CHEF.id,
        signeDirectionParId: DG.id,
        documentId: 'doc-1',
        document: { id: 'doc-1', numero: 'DIP-1', statut: 'GENERE', fichierId: 'f-1', revoqueLe: null },
      }),
    );
    await service().annuler(ID, dto, SCOL);
    expect(tx.diplome.updateMany.mock.calls[0][0].data).toMatchObject({
      statut: 'ANNULE',
      annuleLe: expect.any(Date),
      motifAnnulation: 'Mention erronée',
      cleEnVigueur: null,
    });
    expect(documents.revoquer).toHaveBeenCalledWith(tx, {
      documentId: 'doc-1',
      motif: 'Annulation : Mention erronée',
      acteurId: SCOL.id,
    });
    expect(notifications.notifier.mock.calls[0][1].destinataireIds).toEqual(['user-etu', CHEF.id, DG.id]);
  });

  it('liste : le chef de département ne voit que son département, rien sans fiche active', async () => {
    prisma.diplome.findMany = jest.fn().mockResolvedValue([]);
    prisma.diplome.count = jest.fn().mockResolvedValue(0);
    await service().lister({ page: 1, limit: 20 }, CHEF);
    expect(prisma.diplome.findMany.mock.calls[0][0].where.AND).toEqual([{ departementId: 'dep-1' }]);
    prisma.personnel.findUnique.mockResolvedValueOnce(null);
    await expect(service().lister({ page: 1, limit: 20 }, CHEF)).resolves.toMatchObject({ data: [] });
    expect(prisma.diplome.findMany).toHaveBeenCalledTimes(1);
    await service().lister({ page: 1, limit: 20 }, DG);
    expect(prisma.diplome.findMany.mock.calls[1][0].where.AND).toBeUndefined();
  });
});
