import { ConflictException, NotFoundException } from '@nestjs/common';
import { AuditService } from '../../common/audit/audit.service';
import { FiliereService } from './filiere.service';
import { makePerimetre } from '../../../test/perimetre-test';

interface PrismaMock {
  filiere: {
    findMany: jest.Mock;
    findUnique: jest.Mock;
    create: jest.Mock;
    update: jest.Mock;
    delete: jest.Mock;
    count: jest.Mock;
  };
  departement: { findUnique: jest.Mock };
  auditLog: { create: jest.Mock };
  $transaction: jest.Mock;
}

const FILIERE = {
  id: 'fil-1',
  code: 'SEDU-LIC',
  nom: 'Licence SEDU',
  description: null,
  departementId: 'dep-1',
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
  updatedAt: new Date('2026-01-01T00:00:00.000Z'),
  departement: { code: 'SEDU', nom: 'Sciences de l\'Éducation' },
};

const PAGE_DEFAUT = { page: 1, limit: 20 };
/** Appelant sans restriction de périmètre (rôle ADMIN). */
const ADMIN = { id: 'admin-1', roles: ['ADMIN'] };
const acteurId = 'acteur-1';

describe('FiliereService', () => {
  let service: FiliereService;
  let audit: AuditService;
  let prisma: PrismaMock;

  beforeEach(() => {
    prisma = {
      filiere: {
        findMany: jest.fn().mockResolvedValue([FILIERE]),
        findUnique: jest.fn().mockResolvedValue(FILIERE),
        create: jest.fn().mockResolvedValue(FILIERE),
        update: jest.fn().mockResolvedValue(FILIERE),
        delete: jest.fn().mockResolvedValue(FILIERE),
        count: jest.fn().mockResolvedValue(1),
      },
      departement: { findUnique: jest.fn().mockResolvedValue({ id: 'dep-1' }) },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
      $transaction: jest.fn((callback: (tx: unknown) => unknown) => callback(prisma)),
    };
    audit = new AuditService();
    jest.spyOn(audit, 'record');
    service = new FiliereService(prisma as never, audit, makePerimetre({}));
  });

  function dernierAudit() {
    const appels = (audit.record as jest.Mock).mock.calls;
    return appels[appels.length - 1][1];
  }

  // ── Lecture ───────────────────────────────────────────────────────────────

  it('findAll : filtre par departementId, même where pour findMany et count', async () => {
    const result = await service.findAll({ ...PAGE_DEFAUT, departementId: 'dep-1' }, ADMIN);

    const where = prisma.filiere.findMany.mock.calls[0][0].where;
    expect(where.departementId).toBe('dep-1');
    expect(prisma.filiere.count).toHaveBeenCalledWith({ where });
    expect(result.meta).toEqual({ total: 1, page: 1, limit: 20, totalPages: 1 });
  });

  it('findAll : sans filtre, departementId reste indéfini (aucune restriction)', async () => {
    await service.findAll({ page: 2, limit: 5 }, ADMIN);

    const appel = prisma.filiere.findMany.mock.calls[0][0];
    expect(appel.where.departementId).toBeUndefined();
    expect(appel).toMatchObject({ skip: 5, take: 5, orderBy: { code: 'asc' } });
  });

  it('findOne : renvoie la filière avec le résumé de son département', async () => {
    const result = await service.findOne('fil-1', ADMIN);

    expect(result.departement).toEqual({ code: 'SEDU', nom: 'Sciences de l\'Éducation' });
  });

  it('findOne : introuvable → NotFoundException', async () => {
    prisma.filiere.findUnique.mockResolvedValue(null);

    await expect(service.findOne('absent', ADMIN)).rejects.toBeInstanceOf(NotFoundException);
  });

  // ── Création ──────────────────────────────────────────────────────────────

  it('create : crée la filière rattachée à un département existant', async () => {
    prisma.filiere.findUnique.mockResolvedValue(null);

    await service.create({ code: 'SEDU-LIC', nom: 'Licence SEDU', departementId: 'dep-1' }, acteurId);

    expect(prisma.filiere.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          code: 'SEDU-LIC',
          nom: 'Licence SEDU',
          description: null,
          departementId: 'dep-1',
          sectionId: null,
        },
      }),
    );
  });

  it('create : sans département, aucun contrôle de département', async () => {
    prisma.filiere.findUnique.mockResolvedValue(null);

    await service.create({ code: 'TRANSV', nom: 'Transversale' }, acteurId);

    expect(prisma.departement.findUnique).not.toHaveBeenCalled();
    expect(prisma.filiere.create.mock.calls[0][0].data.departementId).toBeNull();
  });

  it('create : département introuvable → NotFoundException', async () => {
    prisma.filiere.findUnique.mockResolvedValue(null);
    prisma.departement.findUnique.mockResolvedValue(null);

    await expect(
      service.create({ code: 'X', nom: 'X', departementId: 'dep-9' }, acteurId),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.filiere.create).not.toHaveBeenCalled();
  });

  it('create : code déjà utilisé → ConflictException', async () => {
    prisma.filiere.findUnique.mockResolvedValue({ id: 'autre' });

    await expect(service.create({ code: 'SEDU-LIC', nom: 'X' }, acteurId)).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(prisma.filiere.create).not.toHaveBeenCalled();
  });

  // ── Mise à jour ───────────────────────────────────────────────────────────

  it('update : departementId null détache la filière sans contrôle', async () => {
    await service.update('fil-1', { departementId: null }, acteurId);

    expect(prisma.departement.findUnique).not.toHaveBeenCalled();
    expect(prisma.filiere.update.mock.calls[0][0].data.departementId).toBeNull();
  });

  it('update : nouveau département introuvable → NotFoundException', async () => {
    prisma.departement.findUnique.mockResolvedValue(null);

    await expect(
      service.update('fil-1', { departementId: 'dep-9' }, acteurId),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.filiere.update).not.toHaveBeenCalled();
  });

  it('update : code porté par une autre filière → ConflictException', async () => {
    prisma.filiere.findUnique
      .mockResolvedValueOnce(FILIERE)
      .mockResolvedValueOnce({ id: 'fil-2' });

    await expect(service.update('fil-1', { code: 'AUTRE' }, acteurId)).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('update : introuvable → NotFoundException', async () => {
    prisma.filiere.findUnique.mockResolvedValue(null);

    await expect(service.update('absent', { nom: 'X' }, acteurId)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  // ── Suppression ───────────────────────────────────────────────────────────

  it('remove : supprime une filière sans classe', async () => {
    prisma.filiere.findUnique.mockResolvedValue({ code: 'SEDU-LIC', nom: 'Licence', _count: { classes: 0 } });

    await service.remove('fil-1', acteurId);

    expect(prisma.filiere.delete).toHaveBeenCalledWith({ where: { id: 'fil-1' } });
  });

  it('remove : classes rattachées → ConflictException (409)', async () => {
    prisma.filiere.findUnique.mockResolvedValue({ code: 'SEDU-LIC', nom: 'Licence', _count: { classes: 3 } });

    await expect(service.remove('fil-1', acteurId)).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.filiere.delete).not.toHaveBeenCalled();
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('remove : introuvable → NotFoundException', async () => {
    prisma.filiere.findUnique.mockResolvedValue(null);

    await expect(service.remove('absent', acteurId)).rejects.toBeInstanceOf(NotFoundException);
  });

  // ── Audit métier ──────────────────────────────────────────────────────────

  describe('audit métier', () => {
    it('create : CREATE sur Filiere', async () => {
      prisma.filiere.findUnique.mockResolvedValue(null);
      await service.create({ code: 'SEDU-LIC', nom: 'Licence SEDU' }, acteurId);

      expect(dernierAudit()).toMatchObject({
        action: 'CREATE',
        entity: 'Filiere',
        entityId: 'fil-1',
        actorId: acteurId,
      });
    });

    it('update : avant/après du rattachement au département', async () => {
      await service.update('fil-1', { departementId: null }, acteurId);

      expect(dernierAudit().details).toEqual({
        champsModifies: ['departementId'],
        avant: { departementId: 'dep-1' },
        apres: { departementId: null },
      });
    });

    it('remove : DELETE avec le code capturé avant suppression', async () => {
      prisma.filiere.findUnique.mockResolvedValue({ code: 'SEDU-LIC', nom: 'Licence', _count: { classes: 0 } });
      await service.remove('fil-1', acteurId);

      expect(dernierAudit()).toMatchObject({
        action: 'DELETE',
        entity: 'Filiere',
        entityId: 'fil-1',
        details: { code: 'SEDU-LIC' },
      });
    });
  });
});
