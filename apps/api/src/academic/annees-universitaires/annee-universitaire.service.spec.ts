import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { AuditService } from '../../common/audit/audit.service';
import { AnneeUniversitaireService } from './annee-universitaire.service';

interface PrismaMock {
  anneeUniversitaire: {
    findMany: jest.Mock;
    findUnique: jest.Mock;
    create: jest.Mock;
    update: jest.Mock;
    updateMany: jest.Mock;
    delete: jest.Mock;
    count: jest.Mock;
  };
  auditLog: { create: jest.Mock };
  $queryRaw: jest.Mock;
  $transaction: jest.Mock;
}

const ANNEE = {
  id: 'an-2',
  libelle: '2026-2027',
  dateDebut: new Date('2026-10-01T00:00:00.000Z'),
  dateFin: new Date('2027-07-31T00:00:00.000Z'),
  estActive: false,
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
  updatedAt: new Date('2026-01-01T00:00:00.000Z'),
};

const PAGE_DEFAUT = { page: 1, limit: 20 };
const acteurId = 'acteur-1';

describe('AnneeUniversitaireService', () => {
  let service: AnneeUniversitaireService;
  let audit: AuditService;
  let prisma: PrismaMock;

  beforeEach(() => {
    prisma = {
      anneeUniversitaire: {
        findMany: jest.fn().mockResolvedValue([ANNEE]),
        findUnique: jest.fn().mockResolvedValue(ANNEE),
        create: jest.fn().mockResolvedValue(ANNEE),
        update: jest.fn().mockResolvedValue(ANNEE),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
        delete: jest.fn().mockResolvedValue(ANNEE),
        count: jest.fn().mockResolvedValue(1),
      },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
      $queryRaw: jest.fn().mockResolvedValue([]),
      $transaction: jest.fn((callback: (tx: unknown) => unknown) => callback(prisma)),
    };
    audit = new AuditService();
    jest.spyOn(audit, 'record');
    service = new AnneeUniversitaireService(prisma as never, audit);
  });

  function entreesAudit() {
    return (audit.record as jest.Mock).mock.calls.map((appel) => appel[1]);
  }
  function dernierAudit() {
    const entrees = entreesAudit();
    return entrees[entrees.length - 1];
  }

  function ligneSuppression(
    estActive: boolean,
    compteurs: Partial<Record<'inscriptions' | 'fraisScolarite' | 'dossiersInscription' | 'abandons', number>> = {},
  ) {
    return {
      libelle: '2026-2027',
      estActive,
      _count: {
        inscriptions: 0,
        fraisScolarite: 0,
        dossiersInscription: 0,
        abandons: 0,
        ...compteurs,
      },
    };
  }

  // ── Lecture ───────────────────────────────────────────────────────────────

  it('findAll : trie par date de début décroissante et pagine', async () => {
    const result = await service.findAll({ ...PAGE_DEFAUT });

    expect(prisma.anneeUniversitaire.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ orderBy: { dateDebut: 'desc' }, skip: 0, take: 20 }),
    );
    expect(result.meta).toEqual({ total: 1, page: 1, limit: 20, totalPages: 1 });
  });

  it('findAll : filtre estActive, même where pour count', async () => {
    await service.findAll({ ...PAGE_DEFAUT, estActive: true });

    const where = prisma.anneeUniversitaire.findMany.mock.calls[0][0].where;
    expect(where).toEqual({ estActive: true });
    expect(prisma.anneeUniversitaire.count).toHaveBeenCalledWith({ where });
  });

  it('findOne : introuvable → NotFoundException', async () => {
    prisma.anneeUniversitaire.findUnique.mockResolvedValue(null);

    await expect(service.findOne('absent')).rejects.toBeInstanceOf(NotFoundException);
  });

  // ── Création ──────────────────────────────────────────────────────────────

  it('create : crée l\'année, toujours inactive, avec des dates converties', async () => {
    prisma.anneeUniversitaire.findUnique.mockResolvedValue(null);

    await service.create(
      { libelle: '2026-2027', dateDebut: '2026-10-01', dateFin: '2027-07-31' },
      acteurId,
    );

    const data = prisma.anneeUniversitaire.create.mock.calls[0][0].data;
    expect(data.estActive).toBe(false);
    expect(data.dateDebut).toEqual(new Date('2026-10-01'));
    expect(data.dateFin).toEqual(new Date('2027-07-31'));
  });

  it('create : date de fin antérieure à la date de début → BadRequestException', async () => {
    await expect(
      service.create({ libelle: 'X', dateDebut: '2027-07-31', dateFin: '2026-10-01' }, acteurId),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.anneeUniversitaire.create).not.toHaveBeenCalled();
  });

  it('create : date de fin égale à la date de début → BadRequestException', async () => {
    await expect(
      service.create({ libelle: 'X', dateDebut: '2026-10-01', dateFin: '2026-10-01' }, acteurId),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('create : libellé déjà utilisé → ConflictException', async () => {
    prisma.anneeUniversitaire.findUnique.mockResolvedValue({ id: 'autre' });

    await expect(
      service.create({ libelle: '2026-2027', dateDebut: '2026-10-01', dateFin: '2027-07-31' }, acteurId),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.anneeUniversitaire.create).not.toHaveBeenCalled();
  });

  // ── Mise à jour ───────────────────────────────────────────────────────────

  it('update : nouvelle date de fin antérieure à la date de début en base → BadRequestException', async () => {
    await expect(
      service.update('an-2', { dateFin: '2026-09-01' }, acteurId),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.anneeUniversitaire.update).not.toHaveBeenCalled();
  });

  it('update : nouvelle date de début postérieure à la date de fin en base → BadRequestException', async () => {
    await expect(
      service.update('an-2', { dateDebut: '2027-08-01' }, acteurId),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('update : période cohérente → mise à jour sans toucher à estActive', async () => {
    await service.update('an-2', { dateFin: '2027-08-31' }, acteurId);

    const data = prisma.anneeUniversitaire.update.mock.calls[0][0].data;
    expect(data.dateFin).toEqual(new Date('2027-08-31'));
    expect(data).not.toHaveProperty('estActive');
  });

  it('update : libellé porté par une autre année → ConflictException', async () => {
    prisma.anneeUniversitaire.findUnique
      .mockResolvedValueOnce(ANNEE)
      .mockResolvedValueOnce({ id: 'an-1' });

    await expect(
      service.update('an-2', { libelle: '2025-2026' }, acteurId),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('update : introuvable → NotFoundException', async () => {
    prisma.anneeUniversitaire.findUnique.mockResolvedValue(null);

    await expect(service.update('absent', { libelle: 'X' }, acteurId)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  // ── Activation ────────────────────────────────────────────────────────────

  describe('activer', () => {
    beforeEach(() => {
      prisma.anneeUniversitaire.findMany.mockResolvedValue([{ id: 'an-1' }]);
      prisma.anneeUniversitaire.update.mockResolvedValue({ ...ANNEE, estActive: true });
    });

    it('désactive les autres années puis active la cible, dans une seule transaction', async () => {
      const result = await service.activer('an-2', acteurId);

      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(prisma.anneeUniversitaire.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { estActive: true, id: { not: 'an-2' } } }),
      );
      expect(prisma.anneeUniversitaire.updateMany).toHaveBeenCalledWith({
        where: { id: { in: ['an-1'] } },
        data: { estActive: false },
      });
      expect(prisma.anneeUniversitaire.update).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 'an-2' }, data: { estActive: true } }),
      );
      expect(result.estActive).toBe(true);
    });

    it('verrouille la table avant de lire les années actives (activations concurrentes)', async () => {
      await service.activer('an-2', acteurId);

      const ordreVerrou = prisma.$queryRaw.mock.invocationCallOrder[0];
      const ordreLecture = prisma.anneeUniversitaire.findMany.mock.invocationCallOrder[0];
      const ordreDesactivation = prisma.anneeUniversitaire.updateMany.mock.invocationCallOrder[0];
      const ordreActivation = prisma.anneeUniversitaire.update.mock.invocationCallOrder[0];
      expect(ordreVerrou).toBeLessThan(ordreLecture);
      expect(ordreDesactivation).toBeLessThan(ordreActivation);

      const sql = (prisma.$queryRaw.mock.calls[0][0] as string[]).join('');
      expect(sql).toContain('FOR UPDATE');
    });

    it('aucune autre année active : pas de désactivation, activation seule', async () => {
      prisma.anneeUniversitaire.findMany.mockResolvedValue([]);

      await service.activer('an-2', acteurId);

      expect(prisma.anneeUniversitaire.updateMany).not.toHaveBeenCalled();
      expect(prisma.anneeUniversitaire.update).toHaveBeenCalled();
    });

    it('année introuvable → NotFoundException, aucune transaction', async () => {
      prisma.anneeUniversitaire.findUnique.mockResolvedValue(null);

      await expect(service.activer('absent', acteurId)).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('audit : une entrée par année désactivée et une pour l\'année activée, via tx', async () => {
      await service.activer('an-2', acteurId);

      const entrees = entreesAudit();
      expect(entrees).toHaveLength(2);
      expect(entrees[0]).toMatchObject({
        action: 'UPDATE',
        entity: 'AnneeUniversitaire',
        entityId: 'an-1',
        details: { operation: 'DESACTIVATION', remplaceePar: 'an-2' },
      });
      expect(entrees[1]).toMatchObject({
        action: 'UPDATE',
        entity: 'AnneeUniversitaire',
        entityId: 'an-2',
        actorId: acteurId,
        details: {
          operation: 'ACTIVATION',
          anneesDesactivees: ['an-1'],
          avant: { estActive: false },
          apres: { estActive: true },
        },
      });
      for (const appel of (audit.record as jest.Mock).mock.calls) {
        expect(appel[0]).toBe(prisma);
      }
    });

    it('échec de l\'activation : aucune écriture d\'audit', async () => {
      prisma.anneeUniversitaire.update.mockRejectedValueOnce(new Error('coupure'));

      await expect(service.activer('an-2', acteurId)).rejects.toThrow('coupure');
      expect(prisma.auditLog.create).not.toHaveBeenCalled();
    });
  });

  // ── Suppression ───────────────────────────────────────────────────────────

  it('remove : supprime une année inactive et non référencée', async () => {
    prisma.anneeUniversitaire.findUnique.mockResolvedValue(ligneSuppression(false));

    await service.remove('an-2', acteurId);

    expect(prisma.anneeUniversitaire.delete).toHaveBeenCalledWith({ where: { id: 'an-2' } });
    expect(dernierAudit()).toMatchObject({
      action: 'DELETE',
      entity: 'AnneeUniversitaire',
      entityId: 'an-2',
      details: { libelle: '2026-2027' },
    });
  });

  it('remove : année active → ConflictException (409)', async () => {
    prisma.anneeUniversitaire.findUnique.mockResolvedValue(ligneSuppression(true));

    await expect(service.remove('an-2', acteurId)).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.anneeUniversitaire.delete).not.toHaveBeenCalled();
  });

  it.each([
    ['des inscriptions', { inscriptions: 3 }],
    ['des frais de scolarité', { fraisScolarite: 1 }],
    ['des dossiers d\'inscription', { dossiersInscription: 2 }],
    ['des abandons', { abandons: 1 }],
  ] as const)('remove : année portant %s → ConflictException (409)', async (_cas, compteurs) => {
    prisma.anneeUniversitaire.findUnique.mockResolvedValue(ligneSuppression(false, compteurs));

    await expect(service.remove('an-2', acteurId)).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.anneeUniversitaire.delete).not.toHaveBeenCalled();
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('remove : introuvable → NotFoundException', async () => {
    prisma.anneeUniversitaire.findUnique.mockResolvedValue(null);

    await expect(service.remove('absent', acteurId)).rejects.toBeInstanceOf(NotFoundException);
  });

  // ── Audit métier ──────────────────────────────────────────────────────────

  describe('audit métier', () => {
    it('create : CREATE avec dates sérialisées en ISO', async () => {
      prisma.anneeUniversitaire.findUnique.mockResolvedValue(null);
      await service.create(
        { libelle: '2026-2027', dateDebut: '2026-10-01', dateFin: '2027-07-31' },
        acteurId,
      );

      expect(dernierAudit()).toMatchObject({
        action: 'CREATE',
        entity: 'AnneeUniversitaire',
        entityId: 'an-2',
        details: {
          libelle: '2026-2027',
          dateDebut: '2026-10-01T00:00:00.000Z',
          dateFin: '2027-07-31T00:00:00.000Z',
        },
      });
    });

    it('update : avant/après de la date modifiée, en chaînes ISO', async () => {
      await service.update('an-2', { dateFin: '2027-08-31' }, acteurId);

      expect(dernierAudit().details).toEqual({
        champsModifies: ['dateFin'],
        avant: { dateFin: '2027-07-31T00:00:00.000Z' },
        apres: { dateFin: '2027-08-31T00:00:00.000Z' },
      });
    });
  });
});
