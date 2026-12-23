import { NotFoundException } from '@nestjs/common';
import { AuditAction, CategorieNotification } from '@prisma/client';
import { AuditService } from '../common/audit/audit.service';
import { estLienRelatifValide, NotificationsService } from './notifications.service';
import type { NotifierInput } from './notifications.types';

interface ClientMock {
  notification: {
    createMany: jest.Mock;
    findMany: jest.Mock;
    findFirst: jest.Mock;
    count: jest.Mock;
    updateMany: jest.Mock;
  };
  auditLog: { create: jest.Mock; createMany: jest.Mock };
}

interface PrismaMock extends ClientMock {
  $transaction: jest.Mock;
}

const PAGE_1 = { page: 1, limit: 20 };

function makeRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'notif-1',
    categorie: CategorieNotification.VALIDATION_NOTES,
    titre: 'Notes à valider',
    message: 'Le PV de L1 attend votre validation.',
    lien: '/pedagogie/notes/123',
    entity: null,
    entityId: null,
    requiertAccuse: true,
    lueLe: null,
    accuseLe: null,
    createdAt: new Date('2026-12-18T10:00:00Z'),
    ...overrides,
  };
}

function makeClient(): ClientMock {
  return {
    notification: {
      createMany: jest.fn().mockResolvedValue({ count: 1 }),
      findMany: jest.fn().mockResolvedValue([makeRow()]),
      findFirst: jest.fn().mockResolvedValue(makeRow()),
      count: jest.fn().mockResolvedValue(1),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    auditLog: {
      create: jest.fn().mockResolvedValue({}),
      createMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
  };
}

function makeInput(overrides: Partial<NotifierInput> = {}): NotifierInput {
  return {
    destinataireIds: ['user-2'],
    categorie: CategorieNotification.VALIDATION_NOTES,
    titre: 'Notes à valider',
    message: 'Le PV de L1 attend votre validation.',
    lien: '/pedagogie/notes/123',
    ...overrides,
  };
}

function auditData(client: ClientMock, index = 0) {
  return client.auditLog.create.mock.calls[index][0].data;
}

/** Entrées d'audit écrites en une requête par `notifier` (createMany). */
function auditCreation(client: ClientMock, index = 0) {
  return client.auditLog.createMany.mock.calls[0][0].data[index];
}

describe('NotificationsService', () => {
  let service: NotificationsService;
  let audit: AuditService;
  let prisma: PrismaMock;

  beforeEach(() => {
    const base = makeClient();
    prisma = {
      ...base,
      $transaction: jest.fn((callback: (tx: unknown) => unknown) => callback(prisma)),
    };
    audit = new AuditService();
    jest.spyOn(audit, 'record');
    service = new NotificationsService(prisma as never, audit);
  });

  // ── notifier ───────────────────────────────────────────────────────────────

  describe('notifier', () => {
    it('écrit notifications et audit avec le client transmis (tx), jamais avec this.prisma', async () => {
      const tx = makeClient();
      tx.notification.createMany.mockResolvedValue({ count: 2 });

      const ids = await service.notifier(
        tx as never,
        makeInput({ destinataireIds: ['user-2', 'user-3'] }),
        'acteur-1',
      );

      expect(ids).toHaveLength(2);
      expect(tx.notification.createMany).toHaveBeenCalledTimes(1);
      // Audit : une entrée par notification, en une seule requête.
      expect(tx.auditLog.createMany).toHaveBeenCalledTimes(1);
      expect(tx.auditLog.createMany.mock.calls[0][0].data).toHaveLength(2);
      expect(tx.auditLog.create).not.toHaveBeenCalled();
      // Aucune écriture hors de la transaction de l'appelant.
      expect(prisma.$transaction).not.toHaveBeenCalled();
      expect(prisma.notification.createMany).not.toHaveBeenCalled();
      expect(prisma.auditLog.createMany).not.toHaveBeenCalled();
    });

    it('utilise createMany avec un identifiant par destinataire', async () => {
      const tx = makeClient();
      const ids = await service.notifier(
        tx as never,
        makeInput({ destinataireIds: ['user-2', 'user-3'], requiertAccuse: true }),
        'acteur-1',
      );

      const { data } = tx.notification.createMany.mock.calls[0][0];
      expect(data).toHaveLength(2);
      expect(data.map((l: { destinataireId: string }) => l.destinataireId)).toEqual(['user-2', 'user-3']);
      expect(data.map((l: { id: string }) => l.id)).toEqual(ids);
      expect(data[0]).toMatchObject({
        categorie: CategorieNotification.VALIDATION_NOTES,
        lien: '/pedagogie/notes/123',
        requiertAccuse: true,
        entity: null,
        entityId: null,
      });
    });

    it('écrit une entrée d’audit CREATE par notification, avec l’acteur', async () => {
      const tx = makeClient();
      const ids = await service.notifier(
        tx as never,
        makeInput({ destinataireIds: ['user-2', 'user-3'], entity: 'NoteEtudiant', entityId: 'note-9' }),
        'acteur-1',
      );

      expect(tx.auditLog.createMany.mock.calls[0][0].data).toHaveLength(2);
      const premier = auditCreation(tx, 0);
      expect(premier.action).toBe(AuditAction.CREATE);
      expect(premier.entity).toBe('Notification');
      expect(premier.entityId).toBe(ids[0]);
      expect(premier.utilisateurId).toBe('acteur-1');
      expect(premier.details).toMatchObject({
        destinataireId: 'user-2',
        objetEntity: 'NoteEtudiant',
        objetEntityId: 'note-9',
      });
      expect(auditCreation(tx, 1).entityId).toBe(ids[1]);
    });

    it('ignore les destinataires en double', async () => {
      const tx = makeClient();
      const ids = await service.notifier(
        tx as never,
        makeInput({ destinataireIds: ['user-2', 'user-2'] }),
        'acteur-1',
      );
      expect(ids).toHaveLength(1);
      expect(tx.notification.createMany.mock.calls[0][0].data).toHaveLength(1);
    });

    it('aucun destinataire → aucune écriture', async () => {
      const tx = makeClient();
      jest.spyOn(service['logger'], 'warn').mockImplementation(() => undefined);
      const ids = await service.notifier(tx as never, makeInput({ destinataireIds: [] }), 'acteur-1');
      expect(ids).toEqual([]);
      expect(tx.notification.createMany).not.toHaveBeenCalled();
      expect(tx.auditLog.createMany).not.toHaveBeenCalled();
    });

    it('avec PrismaService, ouvre sa propre transaction pour rester atomique', async () => {
      await service.notifier(prisma as never, makeInput(), 'acteur-1');
      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(prisma.notification.createMany).toHaveBeenCalledTimes(1);
      expect(prisma.auditLog.createMany).toHaveBeenCalledTimes(1);
    });

    it('lien absolu → erreur, aucune écriture', async () => {
      const tx = makeClient();
      await expect(
        service.notifier(tx as never, makeInput({ lien: 'https://exemple.org/x' }), 'acteur-1'),
      ).rejects.toThrow(/lien/);
      expect(tx.notification.createMany).not.toHaveBeenCalled();
      expect(tx.auditLog.createMany).not.toHaveBeenCalled();
    });

    it('titre vide → erreur', async () => {
      await expect(
        service.notifier(makeClient() as never, makeInput({ titre: '   ' }), 'acteur-1'),
      ).rejects.toThrow(/titre/);
    });

    it('entity sans entityId → erreur', async () => {
      await expect(
        service.notifier(makeClient() as never, makeInput({ entity: 'NoteEtudiant' }), 'acteur-1'),
      ).rejects.toThrow(/entity/);
    });

    it('lien absent → accepté, stocké à null', async () => {
      const tx = makeClient();
      await service.notifier(tx as never, makeInput({ lien: undefined }), 'acteur-1');
      expect(tx.notification.createMany.mock.calls[0][0].data[0].lien).toBeNull();
    });
  });

  describe('estLienRelatifValide', () => {
    it.each(['/', '/pedagogie/notes/123', '/courrier?statut=EN_ATTENTE#haut', '/a-b_c.d/é'])(
      'accepte %s',
      (lien) => expect(estLienRelatifValide(lien)).toBe(true),
    );

    it.each([
      'https://exemple.org',
      'http://exemple.org/x',
      'javascript:alert(1)',
      '//exemple.org',
      '/\\exemple.org',
      '/a//b',
      'pedagogie/notes',
      '',
      '/a b',
      '/a\nb',
      '/' + 'a'.repeat(500),
    ])('refuse %j', (lien) => expect(estLienRelatifValide(lien)).toBe(false));
  });

  // ── Lecture ────────────────────────────────────────────────────────────────

  describe('findMine', () => {
    it('ne renvoie que les notifications du destinataire, triées et paginées', async () => {
      prisma.notification.count.mockResolvedValue(45);
      const result = await service.findMine({ page: 3, limit: 20 }, 'user-2');

      expect(prisma.notification.findMany).toHaveBeenCalledWith({
        where: { destinataireId: 'user-2' },
        select: expect.any(Object),
        orderBy: { createdAt: 'desc' },
        skip: 40,
        take: 20,
      });
      expect(prisma.notification.count).toHaveBeenCalledWith({ where: { destinataireId: 'user-2' } });
      expect(result.meta).toEqual({ total: 45, page: 3, limit: 20, totalPages: 3 });
    });

    it('nonLues=true → filtre sur lueLe null', async () => {
      await service.findMine({ ...PAGE_1, nonLues: true }, 'user-2');
      expect(prisma.notification.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { destinataireId: 'user-2', lueLe: null } }),
      );
    });

    it('nonLues=false → aucun filtre de lecture', async () => {
      await service.findMine({ ...PAGE_1, nonLues: false }, 'user-2');
      expect(prisma.notification.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { destinataireId: 'user-2' } }),
      );
    });

    it('réponse légère : aucune relation sélectionnée', async () => {
      await service.findMine(PAGE_1, 'user-2');
      const { select } = prisma.notification.findMany.mock.calls[0][0];
      expect(select.destinataire).toBeUndefined();
      expect(Object.values(select).every((v) => v === true)).toBe(true);
    });

    it('aucune notification → totalPages vaut 1', async () => {
      prisma.notification.findMany.mockResolvedValue([]);
      prisma.notification.count.mockResolvedValue(0);
      const result = await service.findMine(PAGE_1, 'user-2');
      expect(result).toEqual({ data: [], meta: { total: 0, page: 1, limit: 20, totalPages: 1 } });
    });
  });

  describe('countUnread', () => {
    it('compte les non lues du seul destinataire', async () => {
      prisma.notification.count.mockResolvedValue(4);
      await expect(service.countUnread('user-2')).resolves.toEqual({ count: 4 });
      expect(prisma.notification.count).toHaveBeenCalledWith({
        where: { destinataireId: 'user-2', lueLe: null },
      });
    });
  });

  // ── Lecture d'une notification ─────────────────────────────────────────────

  describe('markAsRead', () => {
    it('filtre sur { id, destinataireId } et audite la lecture', async () => {
      prisma.notification.findFirst.mockResolvedValue(makeRow({ lueLe: new Date() }));
      const result = await service.markAsRead('notif-1', 'user-2');

      expect(prisma.notification.updateMany).toHaveBeenCalledWith({
        where: { id: 'notif-1', destinataireId: 'user-2', lueLe: null },
        data: { lueLe: expect.any(Date) },
      });
      expect(prisma.notification.findFirst).toHaveBeenCalledWith({
        where: { id: 'notif-1', destinataireId: 'user-2' },
        select: expect.any(Object),
      });
      expect(result.lueLe).toBeInstanceOf(Date);

      expect(prisma.auditLog.create).toHaveBeenCalledTimes(1);
      const data = auditData(prisma);
      expect(data.action).toBe(AuditAction.UPDATE);
      expect(data.entity).toBe('Notification');
      expect(data.entityId).toBe('notif-1');
      expect(data.utilisateurId).toBe('user-2');
      expect(data.details).toMatchObject({ operation: 'LECTURE' });
    });

    it('déjà lue → idempotent, aucun audit', async () => {
      prisma.notification.updateMany.mockResolvedValue({ count: 0 });
      prisma.notification.findFirst.mockResolvedValue(makeRow({ lueLe: new Date() }));
      await service.markAsRead('notif-1', 'user-2');
      expect(prisma.auditLog.create).not.toHaveBeenCalled();
    });

    it('notification d’un autre utilisateur → 404, aucun audit', async () => {
      prisma.notification.updateMany.mockResolvedValue({ count: 0 });
      prisma.notification.findFirst.mockResolvedValue(null);
      await expect(service.markAsRead('notif-autre', 'user-2')).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.auditLog.create).not.toHaveBeenCalled();
    });
  });

  // ── Accusé ─────────────────────────────────────────────────────────────────

  describe('acknowledge', () => {
    it('pose accuseLe, puis lueLe seulement s’il est vide, et audite', async () => {
      await service.acknowledge('notif-1', 'user-2');

      expect(prisma.notification.updateMany).toHaveBeenNthCalledWith(1, {
        where: { id: 'notif-1', destinataireId: 'user-2', accuseLe: null },
        data: { accuseLe: expect.any(Date) },
      });
      expect(prisma.notification.updateMany).toHaveBeenNthCalledWith(2, {
        where: { id: 'notif-1', destinataireId: 'user-2', lueLe: null },
        data: { lueLe: expect.any(Date) },
      });

      expect(prisma.auditLog.create).toHaveBeenCalledTimes(1);
      const data = auditData(prisma);
      expect(data.action).toBe(AuditAction.UPDATE);
      expect(data.entityId).toBe('notif-1');
      expect(data.details).toMatchObject({ operation: 'ACCUSE', lueParAccuse: true });
    });

    it('déjà lue : l’accusé ne réécrit pas la date de lecture', async () => {
      prisma.notification.updateMany
        .mockResolvedValueOnce({ count: 1 }) // accusé posé
        .mockResolvedValueOnce({ count: 0 }); // lueLe déjà renseigné
      await service.acknowledge('notif-1', 'user-2');
      expect(auditData(prisma).details).toMatchObject({ lueParAccuse: false });
    });

    it('déjà accusée → idempotent : aucune autre écriture, aucun audit', async () => {
      const accuseLe = new Date('2026-12-17T08:00:00Z');
      prisma.notification.updateMany.mockResolvedValue({ count: 0 });
      prisma.notification.findFirst.mockResolvedValue(makeRow({ accuseLe, lueLe: accuseLe }));

      const result = await service.acknowledge('notif-1', 'user-2');

      expect(result.accuseLe).toBe(accuseLe);
      expect(prisma.notification.updateMany).toHaveBeenCalledTimes(1);
      expect(prisma.auditLog.create).not.toHaveBeenCalled();
    });

    it('notification d’un autre utilisateur → 404, aucun audit', async () => {
      prisma.notification.updateMany.mockResolvedValue({ count: 0 });
      prisma.notification.findFirst.mockResolvedValue(null);
      await expect(service.acknowledge('notif-autre', 'user-2')).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.notification.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 'notif-autre', destinataireId: 'user-2' } }),
      );
      expect(prisma.auditLog.create).not.toHaveBeenCalled();
    });
  });

  // ── Tout lire ──────────────────────────────────────────────────────────────

  describe('markAllAsRead', () => {
    it('met à jour les seules non lues du destinataire et renvoie le nombre', async () => {
      prisma.notification.updateMany.mockResolvedValue({ count: 7 });
      await expect(service.markAllAsRead('user-2')).resolves.toEqual({ count: 7 });
      expect(prisma.notification.updateMany).toHaveBeenCalledWith({
        where: { destinataireId: 'user-2', lueLe: null },
        data: { lueLe: expect.any(Date) },
      });
    });

    it('écrit une seule entrée d’audit avec le nombre', async () => {
      prisma.notification.updateMany.mockResolvedValue({ count: 7 });
      await service.markAllAsRead('user-2');
      expect(prisma.auditLog.create).toHaveBeenCalledTimes(1);
      const data = auditData(prisma);
      expect(data.action).toBe(AuditAction.UPDATE);
      expect(data.entity).toBe('Notification');
      expect(data.utilisateurId).toBe('user-2');
      expect(data.details).toMatchObject({ operation: 'TOUT_LIRE', count: 7 });
    });

    it('rien à lire → { count: 0 }, aucun audit', async () => {
      prisma.notification.updateMany.mockResolvedValue({ count: 0 });
      await expect(service.markAllAsRead('user-2')).resolves.toEqual({ count: 0 });
      expect(prisma.auditLog.create).not.toHaveBeenCalled();
    });
  });
});
