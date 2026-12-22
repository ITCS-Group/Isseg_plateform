import { ConflictException, NotFoundException } from '@nestjs/common';
import { Prisma, TypeLocal } from '@prisma/client';
import { AuditService } from '../common/audit/audit.service';
import { LocalService } from './local.service';

interface PrismaMock {
  local: {
    findMany: jest.Mock;
    findUnique: jest.Mock;
    create: jest.Mock;
    update: jest.Mock;
    count: jest.Mock;
  };
  auditLog: { create: jest.Mock };
  /** Transaction interactive : exécute le callback avec le mock lui-même comme `tx`. */
  $transaction: jest.Mock;
}

const LOCAL = {
  id: 'loc-1',
  code: 'B1-S101',
  batiment: 'Bâtiment B1',
  libelle: 'Salle 101',
  type: TypeLocal.SALLE_COURS,
  capacite: 60,
  enChantier: false,
  actif: true,
  createdAt: new Date('2026-01-01T00:00:00.000Z'),
  updatedAt: new Date('2026-01-01T00:00:00.000Z'),
};

const CREATION = {
  code: 'B1-S101',
  batiment: 'Bâtiment B1',
  libelle: 'Salle 101',
  type: TypeLocal.SALLE_COURS,
  capacite: 60,
};

const PAGE_DEFAUT = { page: 1, limit: 20 };
const acteurId = 'acteur-1';

function erreurUnicite() {
  return new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
    code: 'P2002',
    clientVersion: '5.22.0',
    meta: { target: ['code'] },
  });
}

describe('LocalService', () => {
  let service: LocalService;
  let audit: AuditService;
  let prisma: PrismaMock;

  beforeEach(() => {
    prisma = {
      local: {
        findMany: jest.fn().mockResolvedValue([LOCAL]),
        findUnique: jest.fn().mockResolvedValue(LOCAL),
        create: jest.fn().mockResolvedValue(LOCAL),
        update: jest.fn().mockResolvedValue(LOCAL),
        count: jest.fn().mockResolvedValue(1),
      },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
      $transaction: jest.fn((callback: (tx: unknown) => unknown) => callback(prisma)),
    };
    audit = new AuditService();
    jest.spyOn(audit, 'record');
    service = new LocalService(prisma as never, audit);
  });

  function dernierAudit() {
    const appels = (audit.record as jest.Mock).mock.calls;
    return appels[appels.length - 1][1];
  }
  function clientDuDernierAudit() {
    const appels = (audit.record as jest.Mock).mock.calls;
    return appels[appels.length - 1][0];
  }
  function whereDeLaListe() {
    return prisma.local.findMany.mock.calls[0][0].where;
  }

  // ── Lecture ───────────────────────────────────────────────────────────────

  describe('findAll', () => {
    it('pagine, trie par bâtiment puis code et renvoie {data, meta}', async () => {
      prisma.local.count.mockResolvedValue(41);

      const result = await service.findAll({ page: 3, limit: 20 });

      expect(prisma.local.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          orderBy: [{ batiment: 'asc' }, { code: 'asc' }],
          skip: 40,
          take: 20,
        }),
      );
      expect(result).toEqual({
        data: [LOCAL],
        meta: { total: 41, page: 3, limit: 20, totalPages: 3 },
      });
    });

    it('sans filtre : aucun critère, tous les locaux (actifs et désactivés)', async () => {
      await service.findAll({ ...PAGE_DEFAUT });

      expect(whereDeLaListe()).toEqual({});
    });

    it('réponse légère : sélection explicite des seuls champs du référentiel', async () => {
      await service.findAll({ ...PAGE_DEFAUT });

      const select = prisma.local.findMany.mock.calls[0][0].select;
      expect(Object.keys(select).sort()).toEqual(
        [
          'actif',
          'batiment',
          'capacite',
          'code',
          'createdAt',
          'enChantier',
          'id',
          'libelle',
          'type',
          'updatedAt',
        ].sort(),
      );
    });

    it('filtres combinés : q, bâtiment (sans casse), type, actif et enChantier', async () => {
      await service.findAll({
        ...PAGE_DEFAUT,
        q: 's101',
        batiment: 'bâtiment b1',
        type: TypeLocal.LABORATOIRE,
        actif: true,
        enChantier: true,
      });

      expect(whereDeLaListe()).toEqual({
        type: TypeLocal.LABORATOIRE,
        actif: true,
        enChantier: true,
        batiment: { equals: 'bâtiment b1', mode: 'insensitive' },
        OR: [
          { code: { contains: 's101', mode: 'insensitive' } },
          { libelle: { contains: 's101', mode: 'insensitive' } },
          { batiment: { contains: 's101', mode: 'insensitive' } },
        ],
      });
    });

    it('filtres booléens à false : appliqués tels quels (locaux désactivés, hors travaux)', async () => {
      await service.findAll({ ...PAGE_DEFAUT, actif: false, enChantier: false });

      const where = whereDeLaListe();
      expect(where.actif).toBe(false);
      expect(where.enChantier).toBe(false);
    });

    it('count reçoit exactement le même where que findMany', async () => {
      await service.findAll({ ...PAGE_DEFAUT, type: TypeLocal.BUREAU, actif: false });

      expect(prisma.local.count).toHaveBeenCalledWith({ where: whereDeLaListe() });
    });
  });

  describe('findOne', () => {
    it('renvoie le local', async () => {
      await expect(service.findOne('loc-1')).resolves.toEqual(LOCAL);
    });

    it('introuvable → NotFoundException', async () => {
      prisma.local.findUnique.mockResolvedValue(null);

      await expect(service.findOne('absent')).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  // ── Création ──────────────────────────────────────────────────────────────

  describe('create', () => {
    beforeEach(() => {
      prisma.local.findUnique.mockResolvedValue(null);
    });

    it('crée le local, hors travaux par défaut, et journalise CREATE via tx', async () => {
      const result = await service.create(CREATION, acteurId);

      expect(prisma.local.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: {
            code: 'B1-S101',
            batiment: 'Bâtiment B1',
            libelle: 'Salle 101',
            type: TypeLocal.SALLE_COURS,
            capacite: 60,
            enChantier: false,
          },
        }),
      );
      expect(result).toEqual(LOCAL);
      expect(dernierAudit()).toEqual({
        action: 'CREATE',
        entity: 'Local',
        entityId: 'loc-1',
        actorId: acteurId,
        details: {
          code: 'B1-S101',
          batiment: 'Bâtiment B1',
          libelle: 'Salle 101',
          type: TypeLocal.SALLE_COURS,
          capacite: 60,
          enChantier: false,
        },
      });
      expect(clientDuDernierAudit()).toBe(prisma);
    });

    it('capacité absente : enregistrée à null ; enChantier fourni : conservé', async () => {
      await service.create({ ...CREATION, capacite: undefined, enChantier: true }, acteurId);

      const data = prisma.local.create.mock.calls[0][0].data;
      expect(data.capacite).toBeNull();
      expect(data.enChantier).toBe(true);
    });

    it('le local n\'est jamais créé désactivé : actif n\'est pas écrit (défaut base : true)', async () => {
      await service.create(CREATION, acteurId);

      expect(prisma.local.create.mock.calls[0][0].data).not.toHaveProperty('actif');
    });

    it('code déjà utilisé → ConflictException, ni écriture ni audit', async () => {
      prisma.local.findUnique.mockResolvedValue({ id: 'autre' });

      await expect(service.create(CREATION, acteurId)).rejects.toBeInstanceOf(ConflictException);
      expect(prisma.local.create).not.toHaveBeenCalled();
      expect(audit.record).not.toHaveBeenCalled();
    });

    it('création concurrente (P2002 sur la contrainte unique) → 409', async () => {
      prisma.local.create.mockRejectedValueOnce(erreurUnicite());

      await expect(service.create(CREATION, acteurId)).rejects.toThrow(
        new ConflictException('Le code de local "B1-S101" est déjà utilisé'),
      );
      expect(audit.record).not.toHaveBeenCalled();
    });

    it('autre erreur Prisma : propagée telle quelle', async () => {
      prisma.local.create.mockRejectedValueOnce(new Error('coupure'));

      await expect(service.create(CREATION, acteurId)).rejects.toThrow('coupure');
    });
  });

  // ── Mise à jour ───────────────────────────────────────────────────────────

  describe('update', () => {
    it('modifie les champs fournis et journalise UPDATE avec avant/après via tx', async () => {
      await service.update('loc-1', { libelle: 'Salle 101 rénovée', capacite: 80 }, acteurId);

      const appel = prisma.local.update.mock.calls[0][0];
      expect(appel.where).toEqual({ id: 'loc-1' });
      expect(appel.data).toMatchObject({ libelle: 'Salle 101 rénovée', capacite: 80 });
      expect(dernierAudit()).toEqual({
        action: 'UPDATE',
        entity: 'Local',
        entityId: 'loc-1',
        actorId: acteurId,
        details: {
          champsModifies: ['libelle', 'capacite'],
          avant: { libelle: 'Salle 101', capacite: 60 },
          apres: { libelle: 'Salle 101 rénovée', capacite: 80 },
        },
      });
      expect(clientDuDernierAudit()).toBe(prisma);
    });

    it('capacité effacée (null) : écrite à null, avant/après dans l\'audit', async () => {
      await service.update('loc-1', { capacite: null }, acteurId);

      expect(prisma.local.update.mock.calls[0][0].data.capacite).toBeNull();
      expect(dernierAudit().details).toEqual({
        champsModifies: ['capacite'],
        avant: { capacite: 60 },
        apres: { capacite: null },
      });
    });

    it('mise en chantier : enChantier passe à true, avant/après journalisés', async () => {
      await service.update('loc-1', { enChantier: true }, acteurId);

      expect(dernierAudit().details).toEqual({
        champsModifies: ['enChantier'],
        avant: { enChantier: false },
        apres: { enChantier: true },
      });
    });

    it('désactivation : actif=false par mise à jour, opération DESACTIVATION dans l\'audit', async () => {
      prisma.local.update.mockResolvedValue({ ...LOCAL, actif: false });

      const result = await service.update('loc-1', { actif: false }, acteurId);

      expect(result.actif).toBe(false);
      expect(prisma.local.update.mock.calls[0][0].data.actif).toBe(false);
      expect(dernierAudit()).toMatchObject({
        action: 'UPDATE',
        entity: 'Local',
        entityId: 'loc-1',
        details: {
          operation: 'DESACTIVATION',
          champsModifies: ['actif'],
          avant: { actif: true },
          apres: { actif: false },
        },
      });
    });

    it('réactivation d\'un local désactivé : opération REACTIVATION', async () => {
      prisma.local.findUnique.mockResolvedValue({ ...LOCAL, actif: false });

      await service.update('loc-1', { actif: true }, acteurId);

      expect(dernierAudit().details).toMatchObject({
        operation: 'REACTIVATION',
        avant: { actif: false },
        apres: { actif: true },
      });
    });

    it('actif inchangé (déjà actif) : pas d\'opération qualifiée', async () => {
      await service.update('loc-1', { actif: true }, acteurId);

      expect(dernierAudit().details).not.toHaveProperty('operation');
    });

    it('corps vide : aucune écriture, aucun audit, renvoie le local courant', async () => {
      const result = await service.update('loc-1', {}, acteurId);

      expect(result).toEqual(LOCAL);
      expect(prisma.$transaction).not.toHaveBeenCalled();
      expect(audit.record).not.toHaveBeenCalled();
    });

    it('nouveau code porté par un autre local → ConflictException', async () => {
      prisma.local.findUnique.mockResolvedValueOnce(LOCAL).mockResolvedValueOnce({ id: 'loc-2' });

      await expect(service.update('loc-1', { code: 'B1-S102' }, acteurId)).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(prisma.local.update).not.toHaveBeenCalled();
      expect(audit.record).not.toHaveBeenCalled();
    });

    it('code inchangé : pas de contrôle d\'unicité superflu', async () => {
      await service.update('loc-1', { code: 'B1-S101' }, acteurId);

      expect(prisma.local.findUnique).toHaveBeenCalledTimes(1);
      expect(prisma.local.update).toHaveBeenCalled();
    });

    it('modification concurrente du code (P2002) → 409', async () => {
      prisma.local.findUnique.mockResolvedValueOnce(LOCAL).mockResolvedValueOnce(null);
      prisma.local.update.mockRejectedValueOnce(erreurUnicite());

      await expect(service.update('loc-1', { code: 'B1-S102' }, acteurId)).rejects.toThrow(
        new ConflictException('Le code de local "B1-S102" est déjà utilisé'),
      );
    });

    it('introuvable → NotFoundException', async () => {
      prisma.local.findUnique.mockResolvedValue(null);

      await expect(service.update('absent', { libelle: 'X' }, acteurId)).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(prisma.local.update).not.toHaveBeenCalled();
    });
  });
});
