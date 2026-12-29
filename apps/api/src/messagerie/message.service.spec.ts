import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { MessageService } from './message.service';

interface PrismaMock {
  $transaction: jest.Mock;
  $queryRaw: jest.Mock;
  utilisateur: { count: jest.Mock };
  fichierStocke: { updateMany: jest.Mock };
  messageInterne: { create: jest.Mock; findMany: jest.Mock; count: jest.Mock; findUnique: jest.Mock; findFirst: jest.Mock };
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
  reponseAId: null,
  _count: { pieces: 0, lectures: 1 },
  pieces: [] as unknown[],
  lectures: [{ utilisateurId: 'user-2', luLe: new Date('2026-12-28T10:00:00Z') }],
};

describe('MessageService', () => {
  let service: MessageService;
  let prisma: PrismaMock;
  const audit = { record: jest.fn() };
  const notifications = { notifier: jest.fn() };
  const limites = { destinatairesMax: 2, destinatairesParHeure: 5, contenuMax: 10, piecesMax: 2 };
  const storage = { enregistrerRegleAcces: jest.fn() };

  beforeEach(() => {
    prisma = {
      $transaction: jest.fn((f: (tx: unknown) => unknown) => f(prisma)),
      $queryRaw: jest.fn().mockResolvedValue([]),
      utilisateur: { count: jest.fn().mockResolvedValue(1) },
      fichierStocke: { updateMany: jest.fn().mockResolvedValue({ count: 0 }) },
      messageInterne: {
        create: jest.fn().mockResolvedValue(MESSAGE_ROW),
        findMany: jest.fn().mockResolvedValue([MESSAGE_ROW]),
        count: jest.fn().mockResolvedValue(1),
        findUnique: jest.fn().mockResolvedValue(MESSAGE_ROW),
        findFirst: jest.fn().mockResolvedValue(null),
      },
    };
    service = new MessageService(
      prisma as never,
      audit as never,
      notifications as never,
      limites,
      storage as never,
    );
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
        details: { destinataires: 1, longueur: 6, pieces: [] },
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
          id: expect.any(String),
          expediteurId: 'user-1',
          contenu: 'Bonjour',
          destinataires: { connect: [{ id: 'user-2' }] },
          pieces: { create: [] },
        },
        select: expect.anything(),
      });
      expect(prisma.fichierStocke.updateMany).not.toHaveBeenCalled();
    });

    it('réponse : rattachée au message et au premier message du fil', async () => {
      atteints();
      const repondre = async () => {
        await service.create({ destinataireIds: ['user-2'], contenu: 'x', reponseAId: 'msg-2' }, 'user-1');
        return prisma.messageInterne.create.mock.lastCall[0].data;
      };
      prisma.messageInterne.findFirst.mockResolvedValue({ id: 'msg-2', filId: null });
      expect(await repondre()).toMatchObject({ reponseAId: 'msg-2', filId: 'msg-2' });
      prisma.messageInterne.findFirst.mockResolvedValue({ id: 'msg-2', filId: 'msg-0' });
      expect(await repondre()).toMatchObject({ reponseAId: 'msg-2', filId: 'msg-0' });
    });

    it('réponse à un message illisible → NotFoundException, rien d’envoyé', async () => {
      atteints();
      await expect(
        service.create({ destinataireIds: ['user-2'], contenu: 'x', reponseAId: 'msg-2' }, 'user-1'),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.messageInterne.create).not.toHaveBeenCalled();
    });

    it('trop de pièces → BadRequestException, rien en base', async () => {
      await expect(
        service.create({ destinataireIds: ['user-2'], contenu: 'x', fichierIds: ['a', 'b', 'c'] }, 'user-1'),
      ).rejects.toThrow(new BadRequestException('Un message ne peut pas avoir plus de 2 pièces jointes.'));
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('pièces : seuls les dépôts libres de l’expéditeur sont rattachés, une seule fois', async () => {
      atteints();
      prisma.fichierStocke.updateMany.mockResolvedValue({ count: 1 });
      await service.create({ destinataireIds: ['user-2'], contenu: 'x', fichierIds: ['f-1', 'f-1'] }, 'user-1');
      const { data } = prisma.messageInterne.create.mock.calls[0][0];
      expect(data.pieces).toEqual({ create: [{ fichierId: 'f-1' }] });
      expect(prisma.fichierStocke.updateMany).toHaveBeenCalledWith({
        where: { id: { in: ['f-1'] }, deposeParId: 'user-1', entity: null },
        data: { entity: 'MessageInterne', entityId: data.id },
      });
    });

    it('pièce absente, d’autrui ou déjà jointe → NotFoundException, aucun message', async () => {
      atteints();
      prisma.fichierStocke.updateMany.mockResolvedValue({ count: 1 });
      await expect(
        service.create({ destinataireIds: ['user-2'], contenu: 'x', fichierIds: ['f-1', 'f-2'] }, 'user-1'),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.messageInterne.create).not.toHaveBeenCalled();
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

    it('accusés : détaillés à l’expéditeur seulement, sa propre lecture au destinataire', async () => {
      const { lectures } = MESSAGE_ROW;
      expect(await service.findOne('msg-1', 'user-1')).toMatchObject({ luLe: null, nombreLectures: 1, lectures });
      expect(await service.findOne('msg-1', 'user-2')).toMatchObject({
        luLe: lectures[0].luLe,
        nombreLectures: null,
        lectures: [],
      });
    });

    it('pièces jointes dans le détail, sans information interne', async () => {
      const fichier = { nomOriginal: 'note.pdf', typeMime: 'application/pdf', taille: 12 };
      prisma.messageInterne.findUnique.mockResolvedValue({
        ...MESSAGE_ROW,
        _count: { pieces: 1, lectures: 0 },
        pieces: [{ fichier: { id: 'f-1', ...fichier } }],
      });
      const result = await service.findOne('msg-1', 'user-2');
      expect(result.nombrePieces).toBe(1);
      expect(result.pieces).toEqual([{ fichierId: 'f-1', ...fichier }]);
    });

    it('expéditeur → accès autorisé', async () => {
      const result = await service.findOne('msg-1', 'user-1');
      expect(result.id).toBe('msg-1');
    });
  });
});
