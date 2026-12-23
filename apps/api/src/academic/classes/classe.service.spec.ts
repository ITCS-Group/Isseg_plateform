import { ConflictException, NotFoundException } from '@nestjs/common';
import { AuditService } from '../../common/audit/audit.service';
import { ClasseService } from './classe.service';
import { makePerimetre } from '../../../test/perimetre-test';

interface PrismaMock {
  classe: {
    findMany: jest.Mock;
    findUnique: jest.Mock;
    create: jest.Mock;
    update: jest.Mock;
    delete: jest.Mock;
    count: jest.Mock;
  };
  filiere: { findUnique: jest.Mock };
  auditLog: { create: jest.Mock };
  $transaction: jest.Mock;
}

const CLASSE = {
  id: 'cla-1',
  codeClasse: 'SEDU-L3-A',
  libelle: 'Licence 3 - Section A',
  niveau: 'L3',
  filiereId: 'fil-1',
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
  updatedAt: new Date('2026-01-01T00:00:00.000Z'),
  filiere: { code: 'SEDU-LIC', nom: 'Licence SEDU' },
};

const PAGE_DEFAUT = { page: 1, limit: 20 };
/** Appelant sans restriction de périmètre (rôle ADMIN). */
const ADMIN = { id: 'admin-1', roles: ['ADMIN'] };
const acteurId = 'acteur-1';

const CREATION = {
  codeClasse: 'SEDU-L3-A',
  libelle: 'Licence 3 - Section A',
  niveau: 'L3',
  filiereId: 'fil-1',
};

describe('ClasseService', () => {
  let service: ClasseService;
  let audit: AuditService;
  let prisma: PrismaMock;

  beforeEach(() => {
    prisma = {
      classe: {
        findMany: jest.fn().mockResolvedValue([CLASSE]),
        findUnique: jest.fn().mockResolvedValue(CLASSE),
        create: jest.fn().mockResolvedValue(CLASSE),
        update: jest.fn().mockResolvedValue(CLASSE),
        delete: jest.fn().mockResolvedValue(CLASSE),
        count: jest.fn().mockResolvedValue(1),
      },
      filiere: { findUnique: jest.fn().mockResolvedValue({ id: 'fil-1' }) },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
      $transaction: jest.fn((callback: (tx: unknown) => unknown) => callback(prisma)),
    };
    audit = new AuditService();
    jest.spyOn(audit, 'record');
    service = new ClasseService(prisma as never, audit, makePerimetre({}));
  });

  function dernierAudit() {
    const appels = (audit.record as jest.Mock).mock.calls;
    return appels[appels.length - 1][1];
  }

  function ligneSuppression(inscriptions: number, dossiersInscription: number, coursScenarises: number) {
    return {
      codeClasse: 'SEDU-L3-A',
      _count: { inscriptions, dossiersInscription, coursScenarises },
    };
  }

  // ── Lecture ───────────────────────────────────────────────────────────────

  it('findAll : filtres filiereId et niveau, même where pour count', async () => {
    await service.findAll({ ...PAGE_DEFAUT, filiereId: 'fil-1', niveau: 'L3' }, ADMIN);

    const appel = prisma.classe.findMany.mock.calls[0][0];
    expect(appel.where).toMatchObject({ filiereId: 'fil-1', niveau: 'L3' });
    expect(appel.orderBy).toEqual({ codeClasse: 'asc' });
    expect(prisma.classe.count).toHaveBeenCalledWith({ where: appel.where });
  });

  it('findAll : recherche q sur code et libellé', async () => {
    await service.findAll({ ...PAGE_DEFAUT, q: 'section' }, ADMIN);

    expect(prisma.classe.findMany.mock.calls[0][0].where.OR).toEqual([
      { codeClasse: { contains: 'section', mode: 'insensitive' } },
      { libelle: { contains: 'section', mode: 'insensitive' } },
    ]);
  });

  it('findAll : pagination → skip/take et totalPages', async () => {
    prisma.classe.count.mockResolvedValue(7);

    const result = await service.findAll({ page: 2, limit: 5 }, ADMIN);

    expect(prisma.classe.findMany).toHaveBeenCalledWith(expect.objectContaining({ skip: 5, take: 5 }));
    expect(result.meta).toEqual({ total: 7, page: 2, limit: 5, totalPages: 2 });
  });

  it('findOne : introuvable → NotFoundException', async () => {
    prisma.classe.findUnique.mockResolvedValue(null);

    await expect(service.findOne('absent', ADMIN)).rejects.toBeInstanceOf(NotFoundException);
  });

  // ── Création ──────────────────────────────────────────────────────────────

  it('create : crée la classe dans une filière existante', async () => {
    prisma.classe.findUnique.mockResolvedValue(null);

    const result = await service.create(CREATION, acteurId);

    expect(prisma.classe.create).toHaveBeenCalledWith(expect.objectContaining({ data: CREATION }));
    expect(result.filiere).toEqual({ code: 'SEDU-LIC', nom: 'Licence SEDU' });
  });

  it('create : filière introuvable → NotFoundException', async () => {
    prisma.classe.findUnique.mockResolvedValue(null);
    prisma.filiere.findUnique.mockResolvedValue(null);

    await expect(service.create(CREATION, acteurId)).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.classe.create).not.toHaveBeenCalled();
  });

  it('create : code déjà utilisé → ConflictException', async () => {
    prisma.classe.findUnique.mockResolvedValue({ id: 'autre' });

    await expect(service.create(CREATION, acteurId)).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.classe.create).not.toHaveBeenCalled();
  });

  // ── Mise à jour ───────────────────────────────────────────────────────────

  it('update : changement de filière contrôlé puis appliqué', async () => {
    await service.update('cla-1', { filiereId: 'fil-2' }, acteurId);

    expect(prisma.filiere.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'fil-2' } }),
    );
    expect(prisma.classe.update.mock.calls[0][0].data.filiereId).toBe('fil-2');
  });

  it('update : nouvelle filière introuvable → NotFoundException', async () => {
    prisma.filiere.findUnique.mockResolvedValue(null);

    await expect(service.update('cla-1', { filiereId: 'fil-9' }, acteurId)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(prisma.classe.update).not.toHaveBeenCalled();
  });

  it('update : code porté par une autre classe → ConflictException', async () => {
    prisma.classe.findUnique
      .mockResolvedValueOnce(CLASSE)
      .mockResolvedValueOnce({ id: 'cla-2' });

    await expect(
      service.update('cla-1', { codeClasse: 'AUTRE' }, acteurId),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('update : introuvable → NotFoundException', async () => {
    prisma.classe.findUnique.mockResolvedValue(null);

    await expect(service.update('absent', { niveau: 'L2' }, acteurId)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  // ── Suppression ───────────────────────────────────────────────────────────

  it('remove : supprime une classe non référencée', async () => {
    prisma.classe.findUnique.mockResolvedValue(ligneSuppression(0, 0, 0));

    await service.remove('cla-1', acteurId);

    expect(prisma.classe.delete).toHaveBeenCalledWith({ where: { id: 'cla-1' } });
  });

  it.each([
    ['des inscriptions', ligneSuppression(4, 0, 0)],
    ['des dossiers d\'inscription', ligneSuppression(0, 2, 0)],
    ['des cours', ligneSuppression(0, 0, 1)],
  ])('remove : classe portant %s → ConflictException (409)', async (_cas, ligne) => {
    prisma.classe.findUnique.mockResolvedValue(ligne);

    await expect(service.remove('cla-1', acteurId)).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.classe.delete).not.toHaveBeenCalled();
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('remove : introuvable → NotFoundException', async () => {
    prisma.classe.findUnique.mockResolvedValue(null);

    await expect(service.remove('absent', acteurId)).rejects.toBeInstanceOf(NotFoundException);
  });

  // ── Audit métier ──────────────────────────────────────────────────────────

  describe('audit métier', () => {
    it('create : CREATE sur Classe', async () => {
      prisma.classe.findUnique.mockResolvedValue(null);
      await service.create(CREATION, acteurId);

      expect(dernierAudit()).toMatchObject({
        action: 'CREATE',
        entity: 'Classe',
        entityId: 'cla-1',
        actorId: acteurId,
      });
    });

    it('update : avant/après du niveau', async () => {
      await service.update('cla-1', { niveau: 'M1' }, acteurId);

      expect(dernierAudit().details).toEqual({
        champsModifies: ['niveau'],
        avant: { niveau: 'L3' },
        apres: { niveau: 'M1' },
      });
    });

    it('remove : DELETE avec le code capturé avant suppression', async () => {
      prisma.classe.findUnique.mockResolvedValue(ligneSuppression(0, 0, 0));
      await service.remove('cla-1', acteurId);

      expect(dernierAudit()).toMatchObject({
        action: 'DELETE',
        entity: 'Classe',
        entityId: 'cla-1',
        details: { codeClasse: 'SEDU-L3-A' },
      });
    });
  });
});
