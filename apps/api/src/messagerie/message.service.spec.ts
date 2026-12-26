import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { MessageService } from './message.service';

interface PrismaMock {
  $transaction: jest.Mock;
  $queryRaw: jest.Mock;
  utilisateur: { count: jest.Mock };
  messageInterne: { create: jest.Mock; findMany: jest.Mock; count: jest.Mock; findUnique: jest.Mock };
}

const PAGE_1 = { page: 1, limit: 20 };

const MESSAGE_ROW = {
  id: 'msg-1',
  expediteurId: 'user-1',
  contenu: 'Bonjour',
  date: new Date(),
  createdAt: new Date(),
  expediteur: { nom: 'Bah', prenom: 'Mamadou' },
  destinataires: [{ id: 'user-2', nom: 'Diallo', prenom: 'Fatou' }],
};

describe('MessageService', () => {
  let service: MessageService;
  let prisma: PrismaMock;
  const audit = { record: jest.fn() };
  const notifications = { notifier: jest.fn() };
  const limites = { destinatairesMax: 2, destinatairesParHeure: 5, contenuMax: 10 };

  beforeEach(() => {
    prisma = {
      $transaction: jest.fn((f: (tx: unknown) => unknown) => f(prisma)),
      $queryRaw: jest.fn().mockResolvedValue([]),
      utilisateur: { count: jest.fn().mockResolvedValue(1) },
      messageInterne: {
        create: jest.fn().mockResolvedValue(MESSAGE_ROW),
        findMany: jest.fn().mockResolvedValue([MESSAGE_ROW]),
        count: jest.fn().mockResolvedValue(1),
        findUnique: jest.fn().mockResolvedValue(MESSAGE_ROW),
      },
    };
    service = new MessageService(prisma as never, audit as never, notifications as never, limites);
  });

  describe('create', () => {
    it('destinataire introuvable → NotFoundException', async () => {
      prisma.messageInterne.findMany.mockResolvedValue([]);
      prisma.utilisateur.count.mockResolvedValue(0);
      await expect(
        service.create({ destinataireIds: ['user-2'], contenu: 'Bonjour' }, 'user-1'),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    const atteints = (...nombres: number[]) =>
      prisma.messageInterne.findMany.mockResolvedValue(
        nombres.map((destinataires) => ({ _count: { destinataires } })),
      );

    it('trop de destinataires ou message trop long → BadRequestException, rien en base', async () => {
      await expect(
        service.create({ destinataireIds: ['a', 'b', 'c'], contenu: 'Bonjour' }, 'user-1'),
      ).rejects.toThrow(new BadRequestException('Un message ne peut pas avoir plus de 2 destinataires.'));
      await expect(
        service.create({ destinataireIds: ['a'], contenu: 'x'.repeat(11) }, 'user-1'),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('quota horaire : dernier envoi permis accepté, suivant refusé en 429', async () => {
      atteints(2, 2);
      await expect(service.create({ destinataireIds: ['user-2'], contenu: 'x' }, 'user-1')).resolves.toBeDefined();
      atteints(2, 2, 1);
      await expect(
        service.create({ destinataireIds: ['user-2'], contenu: 'x' }, 'user-1'),
      ).rejects.toMatchObject({ status: 429 });
      expect(prisma.messageInterne.create).toHaveBeenCalledTimes(1);
    });

    it('destinataire répété : compté et relié une seule fois', async () => {
      atteints();
      await service.create({ destinataireIds: ['user-2', 'user-2', 'user-2'], contenu: 'x' }, 'user-1');
      expect(prisma.utilisateur.count).toHaveBeenCalledWith({
        where: { id: { in: ['user-2'] }, estActif: true },
      });
      expect(prisma.messageInterne.create.mock.calls[0][0].data.destinataires.connect).toEqual([{ id: 'user-2' }]);
    });

    it('audit : nombre de destinataires et longueur, jamais le contenu', async () => {
      atteints();
      await service.create({ destinataireIds: ['user-2'], contenu: 'Secret' }, 'user-1');
      expect(audit.record).toHaveBeenCalledWith(prisma, {
        action: 'CREATE',
        entity: 'MessageInterne',
        entityId: 'msg-1',
        actorId: 'user-1',
        details: { destinataires: 1, longueur: 6 },
      });
    });

    it('notifie les destinataires sans copier le contenu, jamais l’expéditeur', async () => {
      atteints();
      prisma.utilisateur.count.mockResolvedValue(2);
      await service.create({ destinataireIds: ['user-2', 'user-1'], contenu: 'Secret' }, 'user-1');
      const [client, notification, acteur] = notifications.notifier.mock.lastCall;
      expect([client, acteur]).toEqual([prisma, 'user-1']);
      expect(notification).toMatchObject({
        destinataireIds: ['user-2'],
        message: 'Mamadou Bah vous a écrit.',
        lien: '/messages/msg-1',
      });
      expect(JSON.stringify(notification)).not.toContain('Secret');
    });

    it('création réussie', async () => {
      atteints();
      const result = await service.create({ destinataireIds: ['user-2'], contenu: 'Bonjour' }, 'user-1');
      expect(result.id).toBe('msg-1');
      expect(prisma.messageInterne.create).toHaveBeenCalledWith({
        data: {
          expediteurId: 'user-1',
          contenu: 'Bonjour',
          destinataires: { connect: [{ id: 'user-2' }] },
        },
        select: expect.anything(),
      });
    });
  });

  describe('findRecus / findEnvoyes', () => {
    it('findRecus filtre sur les destinataires et pagine', async () => {
      const result = await service.findRecus(PAGE_1, 'user-2');
      expect(prisma.messageInterne.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { destinataires: { some: { id: 'user-2' } } },
          skip: 0,
          take: 20,
        }),
      );
      expect(result.meta).toEqual({ total: 1, page: 1, limit: 20, totalPages: 1 });
    });

    it('findEnvoyes filtre sur l’expéditeur et pagine', async () => {
      await service.findEnvoyes(PAGE_1, 'user-1');
      expect(prisma.messageInterne.findMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { expediteurId: 'user-1' }, skip: 0, take: 20 }),
      );
    });
  });

  describe('findOne', () => {
    it('introuvable → NotFoundException', async () => {
      prisma.messageInterne.findUnique.mockResolvedValue(null);
      await expect(service.findOne('missing', 'user-1')).rejects.toBeInstanceOf(NotFoundException);
    });

    it('ni expéditeur ni destinataire → ForbiddenException', async () => {
      await expect(service.findOne('msg-1', 'user-tiers')).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('destinataire → accès autorisé', async () => {
      const result = await service.findOne('msg-1', 'user-2');
      expect(result.id).toBe('msg-1');
    });

    it('expéditeur → accès autorisé', async () => {
      const result = await service.findOne('msg-1', 'user-1');
      expect(result.id).toBe('msg-1');
    });
  });
});
