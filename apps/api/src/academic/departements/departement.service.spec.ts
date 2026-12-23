import { ConflictException, NotFoundException } from '@nestjs/common';
import { AuditService } from '../../common/audit/audit.service';
import { DepartementService } from './departement.service';
import { makePerimetre } from '../../../test/perimetre-test';

interface PrismaMock {
  departement: {
    findMany: jest.Mock;
    findUnique: jest.Mock;
    create: jest.Mock;
    update: jest.Mock;
    delete: jest.Mock;
    count: jest.Mock;
  };
  personnel: { findUnique: jest.Mock };
  auditLog: { create: jest.Mock };
  /** Transaction interactive : exécute le callback avec le mock lui-même comme `tx`. */
  $transaction: jest.Mock;
}

const DEPARTEMENT = {
  id: 'dep-1',
  code: 'SEDU',
  nom: 'Sciences de l\'Éducation',
  description: 'Département SEDU',
  directeurId: null,
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
  updatedAt: new Date('2026-01-01T00:00:00.000Z'),
};

const PAGE_DEFAUT = { page: 1, limit: 20 };
/** Appelant sans restriction de périmètre (rôle ADMIN). */
const ADMIN = { id: 'admin-1', roles: ['ADMIN'] };
const acteurId = 'acteur-1';

describe('DepartementService', () => {
  let service: DepartementService;
  let audit: AuditService;
  let prisma: PrismaMock;

  beforeEach(() => {
    prisma = {
      departement: {
        findMany: jest.fn().mockResolvedValue([DEPARTEMENT]),
        findUnique: jest.fn().mockResolvedValue(DEPARTEMENT),
        create: jest.fn().mockResolvedValue(DEPARTEMENT),
        update: jest.fn().mockResolvedValue(DEPARTEMENT),
        delete: jest.fn().mockResolvedValue(DEPARTEMENT),
        count: jest.fn().mockResolvedValue(1),
      },
      personnel: { findUnique: jest.fn().mockResolvedValue({ id: 'pers-1' }) },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
      $transaction: jest.fn((callback: (tx: unknown) => unknown) => callback(prisma)),
    };
    audit = new AuditService();
    jest.spyOn(audit, 'record');
    service = new DepartementService(prisma as never, audit, makePerimetre({}));
  });

  function dernierAudit() {
    const appels = (audit.record as jest.Mock).mock.calls;
    return appels[appels.length - 1][1];
  }
  function clientDuDernierAudit() {
    const appels = (audit.record as jest.Mock).mock.calls;
    return appels[appels.length - 1][0];
  }

  /** Ligne renvoyée par remove() (sélection avec compteurs de références). */
  function ligneSuppression(filieres: number, personnels: number) {
    return { code: 'SEDU', nom: 'Sciences de l\'Éducation', _count: { filieres, personnels } };
  }

  // ── Lecture ───────────────────────────────────────────────────────────────

  it('findAll : pagine, trie par code et renvoie {data, meta}', async () => {
    prisma.departement.count.mockResolvedValue(41);

    const result = await service.findAll({ page: 3, limit: 20 }, ADMIN);

    expect(prisma.departement.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ orderBy: { code: 'asc' }, skip: 40, take: 20 }),
    );
    expect(result.meta).toEqual({ total: 41, page: 3, limit: 20, totalPages: 3 });
    expect(result.data).toEqual([DEPARTEMENT]);
  });

  it('findAll : la recherche q filtre code et nom, et count reçoit le même where', async () => {
    await service.findAll({ ...PAGE_DEFAUT, q: 'sedu' }, ADMIN);

    const where = prisma.departement.findMany.mock.calls[0][0].where;
    expect(where.OR).toEqual([
      { code: { contains: 'sedu', mode: 'insensitive' } },
      { nom: { contains: 'sedu', mode: 'insensitive' } },
    ]);
    expect(prisma.departement.count).toHaveBeenCalledWith({ where });
  });

  it('findAll : collection vide → totalPages plancher à 1', async () => {
    prisma.departement.findMany.mockResolvedValue([]);
    prisma.departement.count.mockResolvedValue(0);

    const result = await service.findAll({ ...PAGE_DEFAUT }, ADMIN);

    expect(result.meta).toEqual({ total: 0, page: 1, limit: 20, totalPages: 1 });
  });

  it('findOne : introuvable → NotFoundException', async () => {
    prisma.departement.findUnique.mockResolvedValue(null);

    await expect(service.findOne('absent', ADMIN)).rejects.toBeInstanceOf(NotFoundException);
  });

  // ── Création ──────────────────────────────────────────────────────────────

  it('create : crée le département quand le code est libre', async () => {
    prisma.departement.findUnique.mockResolvedValue(null);

    const result = await service.create(
      { code: 'SEDU', nom: 'Sciences de l\'Éducation', description: 'Département SEDU' },
      acteurId,
    );

    expect(prisma.departement.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ code: 'SEDU', directeurId: null }),
      }),
    );
    expect(result.id).toBe('dep-1');
  });

  it('create : code déjà utilisé → ConflictException, aucune écriture', async () => {
    prisma.departement.findUnique.mockResolvedValue({ id: 'autre' });

    await expect(
      service.create({ code: 'SEDU', nom: 'X', description: 'Y' }, acteurId),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.departement.create).not.toHaveBeenCalled();
  });

  it('create : directeur introuvable → NotFoundException', async () => {
    prisma.departement.findUnique.mockResolvedValue(null);
    prisma.personnel.findUnique.mockResolvedValue(null);

    await expect(
      service.create({ code: 'SEDU', nom: 'X', description: 'Y', directeurId: 'pers-9' }, acteurId),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.departement.create).not.toHaveBeenCalled();
  });

  it('create : directeur dirigeant déjà un autre département → ConflictException', async () => {
    prisma.departement.findUnique
      .mockResolvedValueOnce(null) // assertCodeLibre
      .mockResolvedValueOnce({ id: 'dep-2', code: 'DIDA' }); // directeur déjà en poste

    await expect(
      service.create({ code: 'SEDU', nom: 'X', description: 'Y', directeurId: 'pers-1' }, acteurId),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.departement.create).not.toHaveBeenCalled();
  });

  // ── Mise à jour ───────────────────────────────────────────────────────────

  it('update : modifie uniquement les champs fournis', async () => {
    await service.update('dep-1', { nom: 'Nouveau nom' }, acteurId);

    expect(prisma.departement.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'dep-1' },
        data: { code: undefined, nom: 'Nouveau nom', description: undefined, directeurId: undefined },
      }),
    );
  });

  it('update : directeurId null retire le directeur sans contrôle de personnel', async () => {
    await service.update('dep-1', { directeurId: null }, acteurId);

    expect(prisma.personnel.findUnique).not.toHaveBeenCalled();
    expect(prisma.departement.update.mock.calls[0][0].data.directeurId).toBeNull();
  });

  it('update : code porté par un autre département → ConflictException', async () => {
    prisma.departement.findUnique
      .mockResolvedValueOnce(DEPARTEMENT) // findRowOrThrow
      .mockResolvedValueOnce({ id: 'dep-2' }); // assertCodeLibre

    await expect(service.update('dep-1', { code: 'DIDA' }, acteurId)).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(prisma.departement.update).not.toHaveBeenCalled();
  });

  it('update : conserver son propre code ne déclenche pas de conflit', async () => {
    prisma.departement.findUnique
      .mockResolvedValueOnce(DEPARTEMENT)
      .mockResolvedValueOnce({ id: 'dep-1' });

    await expect(service.update('dep-1', { code: 'SEDU' }, acteurId)).resolves.toBeDefined();
  });

  it('update : rester directeur de son propre département n\'est pas un conflit', async () => {
    prisma.departement.findUnique
      .mockResolvedValueOnce(DEPARTEMENT) // findRowOrThrow
      .mockResolvedValueOnce({ id: 'dep-1', code: 'SEDU' }); // dirige déjà CE département

    await expect(
      service.update('dep-1', { directeurId: 'pers-1' }, acteurId),
    ).resolves.toBeDefined();
  });

  it('update : introuvable → NotFoundException', async () => {
    prisma.departement.findUnique.mockResolvedValue(null);

    await expect(service.update('absent', { nom: 'X' }, acteurId)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  // ── Suppression ───────────────────────────────────────────────────────────

  it('remove : supprime un département non référencé', async () => {
    prisma.departement.findUnique.mockResolvedValue(ligneSuppression(0, 0));

    await service.remove('dep-1', acteurId);

    expect(prisma.departement.delete).toHaveBeenCalledWith({ where: { id: 'dep-1' } });
  });

  it('remove : filières rattachées → ConflictException (409)', async () => {
    prisma.departement.findUnique.mockResolvedValue(ligneSuppression(2, 0));

    await expect(service.remove('dep-1', acteurId)).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.departement.delete).not.toHaveBeenCalled();
  });

  it('remove : personnels affectés → ConflictException (409)', async () => {
    prisma.departement.findUnique.mockResolvedValue(ligneSuppression(0, 5));

    await expect(service.remove('dep-1', acteurId)).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.departement.delete).not.toHaveBeenCalled();
  });

  it('remove : introuvable → NotFoundException', async () => {
    prisma.departement.findUnique.mockResolvedValue(null);

    await expect(service.remove('absent', acteurId)).rejects.toBeInstanceOf(NotFoundException);
  });

  // ── Audit métier ──────────────────────────────────────────────────────────

  describe('audit métier', () => {
    it('create : CREATE sur Departement, attribué à l\'acteur, dans la transaction', async () => {
      prisma.departement.findUnique.mockResolvedValue(null);
      await service.create({ code: 'SEDU', nom: 'X', description: 'Y' }, acteurId);

      const e = dernierAudit();
      expect(e).toMatchObject({ action: 'CREATE', entity: 'Departement', entityId: 'dep-1', actorId: acteurId });
      expect(clientDuDernierAudit()).toBe(prisma);
    });

    it('update : UPDATE avec valeurs avant/après des seuls champs modifiés', async () => {
      await service.update('dep-1', { nom: 'Nouveau nom' }, acteurId);

      const e = dernierAudit();
      expect(e.action).toBe('UPDATE');
      expect(e.details).toEqual({
        champsModifies: ['nom'],
        avant: { nom: 'Sciences de l\'Éducation' },
        apres: { nom: 'Nouveau nom' },
      });
    });

    it('remove : DELETE conservant le code capturé avant suppression', async () => {
      prisma.departement.findUnique.mockResolvedValue(ligneSuppression(0, 0));
      await service.remove('dep-1', acteurId);

      expect(dernierAudit()).toMatchObject({
        action: 'DELETE',
        entity: 'Departement',
        entityId: 'dep-1',
        details: { code: 'SEDU' },
      });
    });

    it('un refus 409 n\'écrit aucun audit', async () => {
      prisma.departement.findUnique.mockResolvedValue(ligneSuppression(1, 0));

      await expect(service.remove('dep-1', acteurId)).rejects.toBeDefined();
      expect(audit.record).not.toHaveBeenCalled();
    });

    it('une mutation en échec n\'écrit aucun audit', async () => {
      prisma.departement.update.mockRejectedValueOnce(new Error('contrainte violée'));

      await expect(service.update('dep-1', { nom: 'X' }, acteurId)).rejects.toThrow(
        'contrainte violée',
      );
      expect(prisma.auditLog.create).not.toHaveBeenCalled();
    });
  });
});
